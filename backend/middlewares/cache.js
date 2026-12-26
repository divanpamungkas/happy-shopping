// Lightweight in-memory TTL cache untuk data publik yang sering dibaca (settings, categories, banners, wilayah)
const MAX_ENTRIES = 500;
const store = new Map();

const get = (key) => {
  const entry = store.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    store.delete(key);
    return undefined;
  }
  return entry.value;
};

const set = (key, value, ttlSeconds = 120) => {
  if (store.size >= MAX_ENTRIES && !store.has(key)) {
    const firstKey = store.keys().next().value;
    if (firstKey !== undefined) store.delete(firstKey);
  }
  store.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
};

const del = (key) => store.delete(key);

const invalidatePrefix = (prefix) => {
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) store.delete(key);
  }
};

const clear = () => store.clear();

module.exports = { get, set, del, invalidatePrefix, clear };
