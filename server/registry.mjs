export async function searchTools(query = '', cursor = '') {
  const url = new URL('https://registry.modelcontextprotocol.io/v0.1/servers');
  url.searchParams.set('limit', '50');
  if (query) url.searchParams.set('search', query);
  if (cursor) url.searchParams.set('cursor', cursor);
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error('Registry returned ' + response.status);
  const data = await response.json();
  return { items: (data.servers || []).filter(x => x._meta?.['io.modelcontextprotocol.registry/official']?.isLatest !== false).map(x => x.server), nextCursor: data.metadata?.nextCursor };
}
