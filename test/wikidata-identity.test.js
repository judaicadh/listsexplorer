const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {parse} = require('csv-parse/sync');
const {stringify} = require('../src/assets/contribution');
const {build} = require('../lib/db');
const {profileMetadata} = require('../lib/profiles');
const {mapData} = require('../lib/map-data');

test('shared Wikidata IDs resolve people and places without removing their original records', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lists-wikidata-'));
  try {
    fs.cpSync(path.join(__dirname, '../data'), dir, {recursive:true});
    const update = (name, additions) => {
      const file = path.join(dir, name + '.csv');
      const rows = parse(fs.readFileSync(file, 'utf8'), {columns:true, bom:true, skip_empty_lines:true});
      fs.writeFileSync(file, stringify([...rows, ...additions(rows)], Object.keys(rows[0])));
    };
    const qid = 'Q999999999999998';
    update('people', () => [
      {id:'wikidata-test-person', name:'Preferred Test', authorities:'https://www.wikidata.org/wiki/' + qid},
      {id:'wikidata-test-person-alias', name:'Alias Test', authorities:'https://wikidata.org/entity/' + qid.toLowerCase() + '/'},
      {id:'wikidata-test-person-conflict', name:'Separate Test', authorities:'https://www.wikidata.org/wiki/' + qid + '|https://www.wikidata.org/wiki/Q1'}
    ]);
    update('places', () => [
      {id:'wikidata-test-place', name:'Preferred Town', authority:qid, lat:'invalid', lon:'1'},
      {id:'wikidata-test-place-alias', name:'Alias Town', authority:'https://www.wikidata.org/wiki/' + qid, lat:'0', lon:'1'},
      {id:'wikidata-test-place-other', name:'Same Coordinates', lat:'0', lon:'1'}
    ]);
    update('entries', rows => ['wikidata-test-person', 'wikidata-test-person-alias'].map((entity_id, index) => ({
      list_id:rows[0].list_id, id:'wikidata-test-entry-' + index,
      name_as_printed:'Original spelling ' + index, entity_id, place_id:index?'wikidata-test-place-alias':'wikidata-test-place'
    })));
    const db = build({dataDir:dir});
    assert.deepEqual(db.errors, []);
    const person = db.people.find(p => p.id === 'wikidata-test-person');
    const place = db.places.find(p => p.id === 'wikidata-test-place');
    assert.ok(db.people.some(p => p.id === 'wikidata-test-person-conflict'));
    assert.ok(db.places.some(p => p.id === 'wikidata-test-place-other'));
    assert.equal(db.peoplePages.find(p => p.id === 'wikidata-test-person-alias').sameWikidataAs, person);
    assert.equal(db.placePages.find(p => p.id === 'wikidata-test-place-alias').sameWikidataAs, place);
    assert.ok(!db.people.some(p => p.id === 'wikidata-test-person-alias'));
    assert.ok(!db.places.some(p => p.id === 'wikidata-test-place-alias'));
    const appearances = person.entries.filter(e => e.id.startsWith('wikidata-test-entry-'));
    assert.equal(appearances.length, 2);
    assert.equal(appearances[1].name_as_printed, 'Original spelling 1');
    assert.equal(appearances[1].entity_id, 'wikidata-test-person-alias');
    assert.equal(appearances[1].place, place);
    assert.deepEqual([place.lat, place.lon], [0, 1]);
    const pins = mapData(db).places.filter(p => p.id.startsWith('wikidata-test-place'));
    const pin = pins.find(p => p.id === place.id);
    assert.deepEqual(pins.map(p => p.id).sort(), ['wikidata-test-place','wikidata-test-place-other']);
    assert.deepEqual([pin.lat, pin.lon], [0, 1]);
    assert.ok(pin.variants.includes('Alias Town'));
    assert.equal(pin.lists[0].entries, 2);
    assert.equal(place.mapUrl, '/map/?place=wikidata-test-place');
    const metadata = profileMetadata(db);
    assert.equal(metadata.entities['wikidata-test-person-alias'].url, person.url);
    assert.equal(metadata.places['wikidata-test-place-alias'], place.name);
  } finally {
    fs.rmSync(dir, {recursive:true, force:true});
  }
});
