export interface BookLinkItem {
  id: 'amazon' | 'casadellibro' | 'fnac' | 'audible' | 'goodreads' | 'storygraph';
  label: string;
  shortLabel: string;
  url: string;
  accentClass: string;
}

/**
 * Construye enlaces directos para comprar, escuchar o consultar un libro en España.
 * Prioriza `isbn` cuando está disponible para resultados exactos.
 */
export function getBookActionLinks(
  title: string,
  author?: string | null,
  isbn?: string | null,
): BookLinkItem[] {
  const cleanTitle = (title || '').trim();
  if (!cleanTitle) return [];

  const cleanAuthor = (author || '').trim();
  const cleanIsbn = (isbn || '').replace(/[^0-9Xx]/g, '');

  const queryTitleAuthor = cleanAuthor && cleanAuthor !== 'Autor desconocido'
    ? `${cleanTitle} ${cleanAuthor}`
    : cleanTitle;
  const preferredQuery = cleanIsbn.length >= 10 ? cleanIsbn : queryTitleAuthor;

  const qPref = encodeURIComponent(preferredQuery);
  const qText = encodeURIComponent(queryTitleAuthor);

  return [
    {
      id: 'amazon',
      label: `Buscar "${cleanTitle}" en Amazon España`,
      shortLabel: 'Amazon',
      url: `https://www.amazon.es/s?k=${qPref}&i=stripbooks`,
      accentClass: 'hover:border-amber-400/50 hover:text-amber-300',
    },
    {
      id: 'casadellibro',
      label: `Buscar "${cleanTitle}" en Casa del Libro`,
      shortLabel: 'Casa del Libro',
      url: `https://www.casadellibro.com/?query=${qPref}`,
      accentClass: 'hover:border-emerald-400/50 hover:text-emerald-300',
    },
    {
      id: 'fnac',
      label: `Buscar "${cleanTitle}" en Fnac España`,
      shortLabel: 'Fnac',
      url: `https://www.fnac.es/SearchResult/ResultList.aspx?Search=${qText}`,
      accentClass: 'hover:border-yellow-400/50 hover:text-yellow-300',
    },
    {
      id: 'audible',
      label: `Buscar "${cleanTitle}" en Audible España`,
      shortLabel: 'Audible',
      url: `https://www.audible.es/search?keywords=${qText}`,
      accentClass: 'hover:border-orange-400/50 hover:text-orange-300',
    },
    {
      id: 'goodreads',
      label: `Consultar "${cleanTitle}" en Goodreads`,
      shortLabel: 'Goodreads',
      url: `https://www.goodreads.com/search?q=${qPref}`,
      accentClass: 'hover:border-sky-400/50 hover:text-sky-300',
    },
    {
      id: 'storygraph',
      label: `Consultar "${cleanTitle}" en StoryGraph`,
      shortLabel: 'StoryGraph',
      url: `https://app.thestorygraph.com/browse?search_term=${qPref}`,
      accentClass: 'hover:border-indigo-400/50 hover:text-indigo-300',
    },
  ];
}
