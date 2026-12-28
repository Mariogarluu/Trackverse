import { MediaType } from '../models/media';

export type EpisodicConfidence = 'episodic' | 'ambiguous' | 'serialized';

export interface EpisodicDetectionResult {
    classification: EpisodicConfidence;
    reason: string;
}

/**
 * Normaliza un título eliminando tildes, signos y artículos iniciales
 * para comparar de forma estable entre español e inglés.
 */
function normalizeTitle(raw: string): string {
    return raw
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/['’"`´:.,!?()\-_/]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Lista curada de series claramente episódicas / autoconclusivas
 * (comedia, animación adulta, animación infantil y antologías).
 */
const CURATED_EPISODIC_TITLES = new Set<string>([
    // Animación adulta
    'the simpsons',
    'los simpson',
    'family guy',
    'padre de familia',
    'american dad',
    'south park',
    'futurama',
    'bobs burgers',
    'rick and morty',
    'rick y morty',
    'king of the hill',
    'beavis and butt head',
    'archer',
    'disenchantment',
    'desencanto',
    'smiling friends',
    'solar opposites',
    'aqua teen hunger force',
    'bojack horseman',
    // Sitcoms / comedia clásica
    'friends',
    'seinfeld',
    'the office',
    'modern family',
    'brooklyn nine nine',
    'how i met your mother',
    'como conoci a vuestra madre',
    'the big bang theory',
    'malcolm in the middle',
    'malcolm',
    'parks and recreation',
    'community',
    'two and a half men',
    'dos hombres y medio',
    'scruff',
    'scrubs',
    'arrested development',
    'it s always sunny in philadelphia',
    'its always sunny in philadelphia',
    'aqui no hay quien viva',
    'la que se avecina',
    'los serrano',
    'aida',
    '7 vidas',
    'siete vidas',
    'paquita salas',
    'camera cafe',
    // Infantil / juvenil episódica
    'spongebob squarepants',
    'bob esponja',
    'phineas and ferb',
    'phineas y ferb',
    'regular show',
    'historias corrientes',
    'adventure time',
    'hora de aventuras',
    'the amazing world of gumball',
    'el asombroso mundo de gumball',
    'gravity falls',
    'bluey',
    'doraemon',
    'shin chan',
    'crayon shin chan',
    'peppa pig',
    'paw patrol',
    'patrulla canina',
    'looney tunes',
    'tom and jerry',
    'tom y jerry',
    'scooby doo',
    'teen titans go',
    'the powerpuff girls',
    'las supernenas',
    'dexters laboratory',
    'el laboratorio de dexter',
    'johnny bravo',
    'courage the cowardly dog',
    'agallas el perro cobarde',
    'fairly oddparents',
    'los padrinos magicos',
    'pokemon',
    'we bare bears',
    'somos osos',
    // Antologías
    'black mirror',
    'love death and robots',
    'love death robots',
    'the twilight zone',
    'inside no 9',
    'secret level',
    'what if',
    'guillermo del toros cabinet of curiosities',
    // Procedimentales ligeros / documentales episódicos
    'the simpsons shorts',
    'mythbusters',
    'cazadores de mitos'
]);

const EPISODIC_GENRES = new Set<string>([
    'comedy',
    'comedia',
    'animation',
    'animacion',
    'kids',
    'infantil',
    'family',
    'familia',
    'reality',
    'talk',
    'documentary',
    'documental',
    'slice of life',
    'recuentos de la vida'
]);

const SERIALIZED_GENRES = new Set<string>([
    'drama',
    'crime',
    'crimen',
    'mystery',
    'misterio',
    'thriller',
    'suspense',
    'war',
    'war & politics',
    'guerra',
    'soap',
    'telenovela',
    'action & adventure',
    'sci-fi & fantasy',
    'ciencia ficcion',
    'psychological',
    'psicologico'
]);

/**
 * Determina si una serie o anime es candidata a verse de forma
 * no correlativa / aleatoria.
 *
 * - `episodic`: alta confianza → conviene preguntar al añadirla.
 * - `ambiguous`: mezcla comedia + drama → no molestar al añadir, dejar toggle en ficha.
 * - `serialized`: historia continua (ej. Breaking Bad, The Last of Us).
 */
export function detectEpisodicSeries(
    type: MediaType,
    title: string,
    originalTitle?: string | null,
    genres?: string[] | null
): EpisodicDetectionResult {
    if (type !== 'show' && type !== 'anime') {
        return { classification: 'serialized', reason: 'No es una serie' };
    }

    const candidates = [title, originalTitle]
        .filter((v): v is string => !!v && v.trim().length > 0)
        .map(normalizeTitle);

    for (const norm of candidates) {
        if (CURATED_EPISODIC_TITLES.has(norm)) {
            return { classification: 'episodic', reason: 'Serie episódica reconocida' };
        }
        // Coincidencia parcial segura para títulos con subtítulo largo (p. ej. "Bob Esponja: ...")
        const basePart = norm.split(' ')[0];
        if (basePart && CURATED_EPISODIC_TITLES.has(norm.replace(/^(el |la |los |las |the )/, ''))) {
            return { classification: 'episodic', reason: 'Serie episódica reconocida' };
        }
    }

    const normalizedGenres = (genres || [])
        .map(g => normalizeTitle(g))
        .filter(Boolean);

    if (normalizedGenres.length > 0) {
        const hasEpisodic = normalizedGenres.some(g => EPISODIC_GENRES.has(g));
        const hasSerialized = normalizedGenres.some(g => SERIALIZED_GENRES.has(g));

        if (hasEpisodic && !hasSerialized) {
            return { classification: 'episodic', reason: 'Comedia, animación o infantil' };
        }
        if (hasEpisodic && hasSerialized) {
            return { classification: 'ambiguous', reason: 'Mezcla de comedia y arco continuo' };
        }
    }

    return { classification: 'serialized', reason: 'Serie con continuidad narrativa' };
}

/**
 * Helper rápido para saber si se debe mostrar el modal al añadir a la biblioteca.
 */
export function shouldPromptPlaybackMode(
    type: MediaType,
    title: string,
    originalTitle?: string | null,
    genres?: string[] | null
): boolean {
    return detectEpisodicSeries(type, title, originalTitle, genres).classification === 'episodic';
}
