function normalize(text) {
  return String(text ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, '').replaceAll('β', 'beta').replaceAll('贝塔', 'beta');
}

export function matchesFactor(row, query) {
  const needle = normalize(query);
  return [row.key, row.displayId, row.name, row.category, row.specification, ...(row.definition?.aliases || [])]
    .some(value => normalize(value).includes(needle));
}
