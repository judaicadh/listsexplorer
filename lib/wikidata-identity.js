function wikidataIdentity(values) {
  const ids = new Set((Array.isArray(values) ? values : String(values || "").split("|")).map(value =>
    /^(?:https?:\/\/(?:www\.)?wikidata\.org\/(?:wiki|entity)\/)?(Q[1-9]\d*)\/?$/i.exec(value.trim())?.[1].toUpperCase()
  ).filter(Boolean));
  return ids.size === 1 ? [...ids][0] : null;
}

// The first catalogue record supplies the public page. Alias records keep their own routes.
function linkWikidataIdentities(rows, index, authorityField) {
  const preferred = new Map();
  const groups = new Map();
  for (const row of rows) {
    if (row.mergedInto) continue;
    const qid = wikidataIdentity(row[authorityField]);
    if (!qid) continue;
    const target = preferred.get(qid);
    if (!target) {
      preferred.set(qid, row);
      continue;
    }
    row.sameWikidataAs = target;
    index.set(row.id, target);
    if (!groups.has(target)) groups.set(target, [target]);
    groups.get(target).push(row);
  }
  for (const [target, members] of groups) {
    target.variants = [...new Set(members.flatMap(row => [row.name, ...row.variants]))].filter(name => name !== target.name);
    if (authorityField === "authorities") {
      target.authorities = [...new Set(members.flatMap(row => row.authorities))];
      continue;
    }
    target.authority = [...new Set(members.flatMap(row => row.authority.split("|")).filter(Boolean))].join("|");
    const coordinatePairs = new Map();
    for (const {lat, lon} of members) {
      if (lat === null || lon === null || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
      coordinatePairs.set(JSON.stringify([lat, lon]), [lat, lon]);
    }
    if ((target.lat === null || target.lon === null) && coordinatePairs.size === 1) {
      [target.lat, target.lon] = coordinatePairs.values().next().value;
    }
  }
  for (const row of rows) {
    if (row.mergedInto?.sameWikidataAs) {
      row.mergedInto = row.mergedInto.sameWikidataAs;
      index.set(row.id, row.mergedInto);
    }
  }
}
module.exports = {linkWikidataIdentities};
