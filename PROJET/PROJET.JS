const { useState, useEffect, useRef, useMemo } = React;

/* ===========================
   Runtime config (config.js / Docker env)
   =========================== */
const APP_CONFIG = window.APP_CONFIG || {};
const IMDB_API_BASE = APP_CONFIG.IMDB_API_BASE || 'https://imdb236.p.rapidapi.com/api/imdb';
const IMDB_API_HOST = APP_CONFIG.RAPIDAPI_IMDB_HOST || 'imdb236.p.rapidapi.com';
const IMDB_API_KEY = APP_CONFIG.RAPIDAPI_IMDB_KEY || '';
const IMDB_API_HEADERS = {
  'x-rapidapi-host': IMDB_API_HOST,
  'x-rapidapi-key': IMDB_API_KEY
};

/* ===========================
   Player
   =========================== */
const PLAYER_BASE = APP_CONFIG.BINGEAPI_BASE || 'https://bingeapi.st';
function getPlayerUrl(movie) {
  // Build player URL for the selected title.
  const id = movie.tmdbId || movie.id;
  const params = new URLSearchParams({
    color: 'e50914',
    autoplay: '1'
  });
  return `${PLAYER_BASE}/embed/movie/${encodeURIComponent(id)}?${params.toString()}`;
}

async function imdbFetch(path) {
  const res = await fetch(`${IMDB_API_BASE}${path}`, { headers: IMDB_API_HEADERS });
  if (!res.ok) throw new Error(`Service error ${res.status}`);
  return res.json();
}

function formatRuntime(minutes) {
  if (!minutes || minutes <= 0) return 'N/A';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function mapMovie(m) {
  const rating = typeof m.averageRating === 'number' ? m.averageRating : (m.rating || 0);
  const cast = Array.isArray(m.cast) ? m.cast.slice(0, 4).map(c => c.fullName).filter(Boolean).join(', ') : '';
  const director = Array.isArray(m.directors) ? m.directors.map(d => d.fullName).filter(Boolean).join(', ') : '';
  return {
    id: m.id,
    title: m.primaryTitle || m.originalTitle || 'Untitled',
    originalTitle: m.originalTitle || '',
    year: m.startYear || (m.releaseDate ? String(m.releaseDate).slice(0, 4) : ''),
    duration: formatRuntime(m.runtimeMinutes),
    rating: rating ? Number(rating.toFixed(1)) : 'N/A',
    match: rating ? Math.min(99, Math.max(60, Math.round(rating * 10))) : 85,
    quality: (m.runtimeMinutes && m.runtimeMinutes > 0) ? (rating >= 7.5 ? '4K' : 'HD') : 'HD',
    maturity: m.contentRating || 'NR',
    genres: Array.isArray(m.genres) && m.genres.length ? m.genres : ['Movie'],
    description: m.description || 'No description available.',
    poster: m.primaryImage || (m.thumbnails && m.thumbnails[2] && m.thumbnails[2].url) || '',
    backdrop: m.primaryImage || '',
    cast,
    director,
    trailer: m.trailer || null,
    raw: m
  };
}

async function fetchGenreMovies(genre, rows = 25) {
  try {
    const data = await imdbFetch(`/search?type=movie&genre=${encodeURIComponent(genre)}&rows=${rows}&sortOrder=DESC&sortField=numVotes`);
    return Array.isArray(data?.results) ? data.results : [];
  } catch (e) {
    console.warn('Genre fetch failed:', genre, e);
    return [];
  }
}

async function loadMovies() {
  const genresToFetch = ['Action', 'Comedy', 'Drama', 'Thriller', 'Sci-Fi', 'Horror', 'Romance', 'Adventure', 'Animation', 'Crime', 'Fantasy', 'Mystery', 'Family'];
  const [popularRaw, topRaw, boxOfficeRaw, ...genreResults] = await Promise.all([
    imdbFetch('/most-popular-movies'),
    imdbFetch('/top250-movies'),
    imdbFetch('/top-box-office').catch(() => []),
    ...genresToFetch.map(g => fetchGenreMovies(g, 25))
  ]);

  const popular = Array.isArray(popularRaw) ? popularRaw.map(mapMovie) : [];
  const top250 = Array.isArray(topRaw) ? topRaw.map(mapMovie) : [];
  const boxOffice = Array.isArray(boxOfficeRaw) ? boxOfficeRaw.map(mapMovie) : [];

  const genreBuckets = {};
  genreResults.forEach((list, idx) => {
    const g = genresToFetch[idx];
    genreBuckets[g] = (Array.isArray(list) ? list : []).map(mapMovie).filter(Boolean);
  });

  // Deduplicate for "all"
  const seen = new Set();
  const all = [];
  [...popular, ...boxOffice, ...top250, ...Object.values(genreBuckets).flat()].forEach(m => {
    if (m && m.id && !seen.has(m.id)) { seen.add(m.id); all.push(m); }
  });

  return { popular, top250, boxOffice, genreBuckets, all };
}

async function searchMovies(query) {
  const q = query.trim();
  if (!q) return [];
  const data = await imdbFetch(`/search?primaryTitleAutocomplete=${encodeURIComponent(q)}&type=movie&rows=20`);
  const results = Array.isArray(data) ? data : (data && Array.isArray(data.results) ? data.results : []);
  return results.map(mapMovie);
}

function getYouTubeId(url) {
  if (!url || typeof url !== 'string') return '';
  try {
    const u = new URL(url);
    if (u.hostname.includes('youtu.be')) return u.pathname.replace('/', '').trim();
    const v = u.searchParams.get('v');
    if (v) return v;
    const m = u.pathname.match(/\/(?:embed|shorts)\/([^/?]+)/);
    return m ? m[1] : '';
  } catch {
    const m = String(url).match(/(?:v=|youtu\.be\/|embed\/)([A-Za-z0-9_-]{6,})/);
    return m ? m[1] : '';
  }
}
function getYouTubeEmbedUrl(url) {
  const id = getYouTubeId(url);
  if (!id) return '';
  const params = new URLSearchParams({
    autoplay: '1',
    mute: '1',
    controls: '0',
    loop: '1',
    playlist: id,
    playsinline: '1',
    modestbranding: '1',
    rel: '0',
    iv_load_policy: '3',
    disablekb: '1',
    fs: '0',
    cc_load_policy: '0'
  });
  return `https://www.youtube.com/embed/${id}?${params.toString()}`;
}

const GENRES = [
  { name: 'Action', image: 'https://images.unsplash.com/photo-1536440136628-849c177e76a1?auto=format&fit=crop&w=800&q=70' },
  { name: 'Sci-Fi', image: 'https://images.unsplash.com/photo-1534447677768-be436bb09401?auto=format&fit=crop&w=800&q=70' },
  { name: 'Drama', image: 'https://images.unsplash.com/photo-1485846234645-a62644f84728?auto=format&fit=crop&w=800&q=70' },
  { name: 'Comedy', image: 'https://images.unsplash.com/photo-1517604931442-7e0c8ed2963c?auto=format&fit=crop&w=800&q=70' },
  { name: 'Horror', image: 'https://images.unsplash.com/photo-1509248961158-e54f6934749c?auto=format&fit=crop&w=800&q=70' },
  { name: 'Romance', image: 'https://images.unsplash.com/photo-1518676590629-3dcbd9c5a5c9?auto=format&fit=crop&w=800&q=70' },
];

/* ===========================
   Small UI pieces
   =========================== */
function IconPlay({ size = 24 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M8 5.5v13l11-6.5L8 5.5z" />
    </svg>
  );
}
function IconPlus() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}
function IconInfo() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7h.01M11 11h1v5h1" />
    </svg>
  );
}
function IconSearch() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-3.5-3.5" />
    </svg>
  );
}
function IconBell() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M15 17h5l-1.4-1.4A2 2 0 0 1 18 14.2V11a6 6 0 1 0-12 0v3.2a2 2 0 0 1-.6 1.4L4 17h5" />
      <path d="M9 17a3 3 0 0 0 6 0" />
    </svg>
  );
}
function IconStar() {
  return <span className="star" aria-hidden="true">★</span>;
}
function IconCheck() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

const MY_LIST_KEY = 'seenema_my_list';
const CONTINUE_KEY = 'seenema_continue_watching';

function loadStoredList(key) {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
function saveStoredList(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}
function toListMovie(movie) {
  return {
    id: movie.id,
    title: movie.title || 'Untitled',
    year: movie.year || '',
    duration: movie.duration || 'N/A',
    rating: movie.rating || 'N/A',
    match: movie.match || 85,
    quality: movie.quality || 'HD',
    maturity: movie.maturity || 'NR',
    genres: Array.isArray(movie.genres) ? movie.genres : ['Movie'],
    description: movie.description || '',
    poster: movie.poster || '',
    backdrop: movie.backdrop || movie.poster || '',
    trailer: movie.trailer || null
  };
}

function useLockBody(locked) {
  useEffect(() => {
    if (!locked) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [locked]);
}

/* ===========================
   Navbar
   =========================== */
function Navbar({ onSearch, searchValue, onNavigate, activeSection }) {
  const [scrolled, setScrolled] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 30);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (searchOpen && inputRef.current) inputRef.current.focus();
  }, [searchOpen]);

  const navItems = [
    { label: 'Home', id: 'home' },
    { label: 'Movies', id: 'movies' },
    { label: 'New & Popular', id: 'new' },
    { label: 'Top Rated', id: 'top' },
    { label: 'My List', id: 'mylist' },
  ];

  const handleNav = (e, id) => {
    e.preventDefault();
    setMobileOpen(false);
    onNavigate(id);
  };

  return (
    <header className={`navbar ${scrolled ? 'scrolled' : ''}`}>
      <div className="container nav-inner">
        <a className="brand" href="#home" onClick={(e) => handleNav(e, 'home')}>
          <img src="logo.png" alt="Seenema logo" className="brand-logo-img" />
          <span className="brand-name">Seen<span>ema</span></span>
        </a>

        <nav className="nav-links" aria-label="Primary">
          {navItems.map(item => (
            <a
              key={item.id}
              href={`#${item.id}`}
              className={activeSection === item.id ? 'active' : ''}
              onClick={(e) => handleNav(e, item.id)}
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="nav-actions">
          <div className={`search-wrap ${(searchOpen || searchValue) ? 'open' : ''}`}>
            {!(searchOpen || searchValue) ? (
              <button
                className="btn-icon search-toggle"
                aria-label="Open search"
                onClick={() => {
                  setSearchOpen(true);
                  setTimeout(() => inputRef.current && inputRef.current.focus(), 0);
                }}
              >
                <IconSearch />
              </button>
            ) : (
              <div className="search-field">
                <span className="search-field-icon" aria-hidden="true">
                  <IconSearch />
                </span>
                <input
                  ref={inputRef}
                  className="search-input"
                  type="text"
                  placeholder="Search movies, genres..."
                  value={searchValue}
                  onChange={(e) => onSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      onSearch('');
                      setSearchOpen(false);
                      inputRef.current && inputRef.current.blur();
                    }
                  }}
                  onBlur={() => { if (!searchValue) setSearchOpen(false); }}
                  aria-label="Search movies"
                  autoFocus
                />
                <button
                  type="button"
                  className="search-clear"
                  aria-label={searchValue ? 'Clear search' : 'Close search'}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    if (searchValue) {
                      onSearch('');
                      setTimeout(() => inputRef.current && inputRef.current.focus(), 0);
                    } else {
                      setSearchOpen(false);
                    }
                  }}
                >
                  {searchValue ? '×' : '✕'}
                </button>
              </div>
            )}
          </div>
          <button className="btn-icon" aria-label="Notifications" title="Notifications">
            <IconBell />
          </button>
          <div className="avatar" title="Profile" aria-label="Profile">M</div>
          <button
            className="hamburger"
            aria-label="Toggle menu"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen(v => !v)}
          >
            <span></span><span></span><span></span>
          </button>
        </div>
      </div>

      <div className={`mobile-nav ${mobileOpen ? 'open' : ''}`}>
        {navItems.map(item => (
          <a
            key={item.id}
            href={`#${item.id}`}
            className={activeSection === item.id ? 'active' : ''}
            onClick={(e) => handleNav(e, item.id)}
          >
            {item.label}
          </a>
        ))}
      </div>
    </header>
  );
}

/* ===========================
   Hero
   =========================== */
function Hero({ movie, onPlay, onMore, slides, activeIndex, onSelectSlide, onToggleList, isInList }) {
  if (!movie) return null;
  return (
    <section className="hero" id="home">
      <div className="hero-bg" aria-hidden="true">
        {slides.map((s, i) => (
          <div
            key={s.id}
            className={`hero-bg-slide ${i === activeIndex ? 'active' : ''}`}
          >
            {s.bgVideoUrl ? (
              <iframe
                className="hero-bg-video hero-bg-iframe"
                src={i === activeIndex ? s.bgVideoUrl : 'about:blank'}
                title={`${s.title} trailer background`}
                loading={i === activeIndex ? 'eager' : 'lazy'}
                tabIndex="-1"
                allow="autoplay; encrypted-media; picture-in-picture"
                referrerPolicy="strict-origin-when-cross-origin"
              />
            ) : null}
            <img className="hero-bg-fallback" src={s.backdrop || s.poster} alt="" />
          </div>
        ))}
        <div className="hero-overlay"></div>
      </div>

      <div className="container">
        <div className="hero-content" key={movie.id}>
          <div className="hero-badge">
            <span className="dot"></span>
            #1 Featured Today
          </div>
          <h1 className="hero-title">{movie.title}</h1>

          <div className="hero-meta">
            <span className="match">{movie.match}% Match</span>
            <span>{movie.year}</span>
            <span className="sep">|</span>
            <span>{movie.duration}</span>
            <span className="quality">{movie.quality}</span>
            <span className="quality">{movie.maturity}</span>
            <span className="rating"><IconStar /> {movie.rating}</span>
          </div>

          <p className="hero-desc">{movie.description}</p>

          <div className="hero-actions">
            <button className="btn btn-primary" onClick={() => onPlay(movie)}>
              <IconPlay size={20} />
              Play Now
            </button>
            <button className="btn btn-ghost" onClick={() => onMore(movie)}>
              <IconInfo />
              More Info
            </button>
            <button className={`btn btn-icon ${isInList && isInList(movie) ? 'active' : ''}`} aria-label={isInList && isInList(movie) ? 'Remove from My List' : 'Add to My List'} title={isInList && isInList(movie) ? 'Remove from My List' : 'Add to My List'} onClick={() => onToggleList(movie)}>
              {isInList && isInList(movie) ? <IconCheck /> : <IconPlus />}
            </button>
          </div>

          <div className="hero-genres">
            {movie.genres.slice(0, 3).map(g => <span key={g}>{g}</span>)}
          </div>

          <div className="hero-dots" aria-label="Featured slides">
            {slides.map((s, i) => (
              <button
                key={s.id}
                className={`hero-dot ${i === activeIndex ? 'active' : ''}`}
                aria-label={`Show ${s.title}`}
                aria-pressed={i === activeIndex}
                onClick={() => onSelectSlide(i)}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ===========================
   Movie Card & Row
   =========================== */
function MovieCard({ movie, onOpen, badge }) {
  return (
    <article className="movie-card" onClick={() => onOpen(movie)} role="button" tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter') onOpen(movie); }}
      aria-label={`Open ${movie.title} details`}>
      <div className="card-poster">
        <img src={movie.poster} alt={`${movie.title} poster`} loading="lazy" />
        <div className="card-overlay">
          <div className="play-circle">
            <IconPlay />
          </div>
        </div>
        {badge ? <span className={`card-badge ${badge === 'TOP 10' ? 'top' : ''}`}>{badge}</span> : null}
        <div className="card-rating"><IconStar /> {movie.rating}</div>
      </div>
      <div className="card-info">
        <h3 className="card-title" title={movie.title}>{movie.title}</h3>
        <div className="card-meta">
          <span>{movie.year}</span>
          <span className="dot-sep">●</span>
          <span>{movie.genres[0]}</span>
        </div>
      </div>
    </article>
  );
}

function MovieRow({ id, title, subtitle, movies, onOpen, badgeFor }) {
  if (!movies || movies.length === 0) return null;
  return (
    <section className="section" id={id}>
      <div className="container">
        <div className="section-header">
          <div>
            <h2 className="section-title">{title}</h2>
            {subtitle ? <p className="section-sub">{subtitle}</p> : null}
          </div>
        </div>
        <div className="row-scroll">
          {movies.map((m, i) => (
            <MovieCard
              key={m.id}
              movie={m}
              onOpen={onOpen}
              badge={badgeFor ? badgeFor(m, i) : null}
            />
          ))}
        </div>
      </div>
    </section>
  );
}



/* ===========================
   Featured Banner
   =========================== */
function FeaturedBanner({ movie, onPlay, onMore, onToggleList, isInList }) {
  if (!movie) return null;
  const bgVideoUrl = getYouTubeEmbedUrl(movie.trailer);
  return (
    <div className="container">
      <section className="featured-banner" aria-label="Featured movie">
        <div className="featured-bg">
          {bgVideoUrl ? (
            <iframe
              className="featured-bg-video hero-bg-iframe"
              src={bgVideoUrl}
              title={`${movie.title} trailer background`}
              loading="lazy"
              tabIndex="-1"
              allow="autoplay; encrypted-media; picture-in-picture"
              referrerPolicy="strict-origin-when-cross-origin"
            />
          ) : null}
          <img className="featured-bg-fallback" src={movie.backdrop || movie.poster} alt="" loading="lazy" />
          <div className="featured-overlay"></div>
        </div>
        <div className="featured-content">
          <span className="featured-label">Featured This Week</span>
          <h2>{movie.title}</h2>
          <div className="hero-meta" style={{ marginBottom: 16 }}>
            <span className="rating"><IconStar /> {movie.rating}</span>
            <span>{movie.year}</span>
            <span className="sep">|</span>
            <span>{movie.duration}</span>
            <span className="quality">{movie.quality}</span>
          </div>
          <p>{movie.description}</p>
          <div className="hero-actions" style={{ marginBottom: 0 }}>
            <button className="btn btn-primary" onClick={() => onPlay(movie)}>
              <IconPlay size={20} /> Play
            </button>
            <button className="btn btn-ghost" onClick={() => onToggleList(movie)}>
              {isInList && isInList(movie) ? <IconCheck /> : <IconPlus />} {isInList && isInList(movie) ? 'In My List' : 'My List'}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

/* ===========================
   Genres
   =========================== */
function Genres({ genres, onSelect }) {
  return (
    <section className="section" id="genres">
      <div className="container">
        <div className="section-header">
          <div>
            <h2 className="section-title">Browse by Genre</h2>
            <p className="section-sub">Find something that matches your mood</p>
          </div>
        </div>
        <div className="genre-grid">
          {genres.map(g => (
            <button className="genre-card" key={g.name} onClick={() => onSelect(g.name)} aria-label={`Browse ${g.name}`}>
              <img src={g.image} alt="" loading="lazy" />
              <div className="genre-overlay"></div>
              <span className="genre-name">{g.name}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ===========================
   Player Modal
   =========================== */
function PlayerModal({ movie, onClose }) {
  useLockBody(!!movie);

  useEffect(() => {
    if (!movie) return;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [movie, onClose]);

  if (!movie) return null;

  const src = getPlayerUrl(movie);

  return (
    <div className="player-backdrop" role="dialog" aria-modal="true" aria-label={`Playing ${movie.title}`} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="player-modal">
        <div className="player-header">
          <div>
            <h3 className="player-title">{movie.title}</h3>
            <div className="player-sub">
              {movie.year}{movie.duration !== 'N/A' ? ` • ${movie.duration}` : ''} • {movie.maturity}
            </div>
          </div>
          <div className="player-actions">
            <a className="btn btn-ghost" style={{padding:'10px 14px'}} href={src} target="_blank" rel="noreferrer">Open in new tab</a>
            <button className="player-close" onClick={onClose} aria-label="Close player">×</button>
          </div>
        </div>

        <div className="player-frame-wrap">
          <iframe
            src={src}
            title={movie.title}
            allowFullScreen
            allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
            referrerPolicy="origin"
          />
        </div>


      </div>
    </div>
  );
}

/* ===========================
   Modal
   =========================== */
function MovieModal({ movie, onClose, onPlay, onToggleList, isInList }) {
  useLockBody(!!movie);
  useEffect(() => {
    if (!movie) return;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [movie, onClose]);

  if (!movie) return null;

  const castText = movie.cast || (movie.raw && Array.isArray(movie.raw.cast) ? movie.raw.cast.slice(0,4).map(c => c.fullName).join(', ') : '—');
  const directorText = movie.director || (movie.raw && Array.isArray(movie.raw.directors) ? movie.raw.directors.map(d => d.fullName).join(', ') : '—');

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={movie.title} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal">
        <div className="modal-hero">
          <img src={movie.backdrop || movie.poster} alt="" />
          <div className="modal-hero-overlay"></div>
          <button className="modal-close" onClick={onClose} aria-label="Close details">×</button>
          <div className="modal-play">
            <button className="btn btn-primary" onClick={() => onPlay(movie)}>
              <IconPlay size={20} /> Play
            </button>
            {movie.trailer && (
              <a className="btn btn-ghost" href={movie.trailer} target="_blank" rel="noreferrer">
                Trailer
              </a>
            )}
            <button className="btn btn-ghost" onClick={() => onToggleList(movie)}>
              {isInList && isInList(movie) ? <IconCheck /> : <IconPlus />} {isInList && isInList(movie) ? 'In My List' : 'Add to My List'}
            </button>
          </div>
        </div>
        <div className="modal-body">
          <h2>{movie.title}</h2>
          <div className="modal-meta">
            <span className="match">{movie.match}% Match</span>
            <span>{movie.year}</span>
            <span>{movie.duration}</span>
            <span className="quality">{movie.maturity}</span>
            <span className="quality">{movie.quality}</span>
            <span className="rating"><IconStar /> {movie.rating}</span>
          </div>
          <p className="modal-desc">{movie.description}</p>
          <div className="modal-details">
            <div>
              <span className="detail-label">Genres</span>
              <div className="detail-value">{movie.genres.join(', ')}</div>
            </div>
            <div>
              <span className="detail-label">Cast</span>
              <div className="detail-value">{castText}</div>
            </div>
            <div>
              <span className="detail-label">Director</span>
              <div className="detail-value">{directorText}</div>
            </div>
            <div>
              <span className="detail-label">Maturity</span>
              <div className="detail-value">{movie.maturity}</div>
            </div>

          </div>
        </div>
      </div>
    </div>
  );
}



/* ===========================
   App
   =========================== */
function App() {
  const [popular, setPopular] = useState([]);
  const [top250, setTop250] = useState([]);
  const [boxOffice, setBoxOffice] = useState([]);
  const [genreBuckets, setGenreBuckets] = useState({});
  const [allMovies, setAllMovies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(null);
  const [activeSection, setActiveSection] = useState('home');
  const [selectedMovie, setSelectedMovie] = useState(null);
  const [heroIndex, setHeroIndex] = useState(0);
  const [activeFilter, setActiveFilter] = useState('All');
  const [notice, setNotice] = useState(null);
  const [myList, setMyList] = useState(() => loadStoredList(MY_LIST_KEY));
  const [continueWatching, setContinueWatching] = useState(() => loadStoredList(CONTINUE_KEY));
  const [libraryCount, setLibraryCount] = useState(60);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        const data = await loadMovies();
        if (cancelled) return;
        setPopular(data.popular);
        setTop250(data.top250);
        setBoxOffice(data.boxOffice || []);
        setGenreBuckets(data.genreBuckets || {});
        setAllMovies(data.all);
        setError(null);
      } catch (e) {
        console.error(e);
        if (!cancelled) setError(e.message || 'Failed to load titles.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const heroSlides = useMemo(() => {
    const base = (popular.length ? popular.slice(0, 8) : allMovies.slice(0, 8));
    return base
      .map((m) => ({ ...m, bgVideoUrl: getYouTubeEmbedUrl(m.trailer) }))
      .filter(m => m.bgVideoUrl || m.backdrop || m.poster)
      .slice(0, 5);
  }, [popular, allMovies]);
  const heroMovie = heroSlides[heroIndex] || heroSlides[0];

  // Auto-rotate hero (pause when searching or modal open)
  useEffect(() => {
    if (query || selectedMovie || heroSlides.length === 0) return;
    const t = setInterval(() => {
      setHeroIndex(i => (i + 1) % heroSlides.length);
    }, 6000);
    return () => clearInterval(t);
  }, [query, selectedMovie, heroSlides.length]);

  useEffect(() => {
    // keep index in range when data loads
    if (heroIndex >= heroSlides.length) setHeroIndex(0);
  }, [heroSlides.length, heroIndex]);

  const browseSource = useMemo(() => (allMovies.length ? allMovies : []), [allMovies]);

  const filteredMovies = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = browseSource;

    if (activeFilter !== 'All') {
      list = list.filter(m => (m.genres || []).some(g => g.toLowerCase() === activeFilter.toLowerCase()));
    }

    if (q) {
      const localMatches = list.filter(m =>
        (m.title || '').toLowerCase().includes(q) ||
        (m.originalTitle || '').toLowerCase().includes(q) ||
        (m.genres || []).some(g => g.toLowerCase().includes(q))
      );

      // Merge live API search results (if any) with local matches, de-duped.
      const merged = [];
      const seen = new Set();
      [...searchResults, ...localMatches].forEach(m => {
        if (!m || !m.id || seen.has(m.id)) return;
        // also respect active genre filter for API results
        if (activeFilter !== 'All' && !(m.genres || []).some(g => g.toLowerCase() === activeFilter.toLowerCase())) return;
        // make sure it actually matches the query (API can be fuzzy)
        const hay = `${m.title || ''} ${(m.genres || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) {
          // keep API primaryTitleAutocomplete results even if our local haystack misses
          // (they were returned for this query)
          if (!searchResults.find(r => r.id === m.id)) return;
        }
        seen.add(m.id);
        merged.push(m);
      });
      return merged.slice(0, 40);
    }

    return list.slice(0, 40);
  }, [query, activeFilter, browseSource, searchResults]);

  const trending = popular.slice(0, 18);
  const boxOfficePicks = useMemo(() => (boxOffice.length ? boxOffice.slice(0, 18) : popular.slice(18, 36)), [boxOffice, popular]);
  const newReleases = useMemo(() => {
    return [...allMovies].sort((a,b) => (Number(b.year) || 0) - (Number(a.year) || 0) || (Number(b.rating)||0)-(Number(a.rating)||0)).slice(0, 24);
  }, [allMovies]);
  const topRated = useMemo(() => {
    return [...top250].sort((a,b) => (Number(b.rating) || 0) - (Number(a.rating) || 0)).slice(0, 24);
  }, [top250]);
  const libraryMovies = useMemo(() => {
    return [...allMovies].sort((a,b) => (Number(b.rating) || 0) - (Number(a.rating) || 0) || (Number(b.year)||0)-(Number(a.year)||0));
  }, [allMovies]);

  const featuredPick = top250[0] || popular[5] || allMovies[0];

  const showNotice = (msg) => {
    setNotice(msg);
    window.clearTimeout(showNotice._t);
    showNotice._t = window.setTimeout(() => setNotice(null), 2400);
  };

  const [playingMovie, setPlayingMovie] = useState(null);

  const isInList = (movie) => myList.some(m => m.id === movie.id);

  const toggleMyList = (movie) => {
    if (!movie) return;
    setMyList(prev => {
      const exists = prev.some(m => m.id === movie.id);
      const next = exists ? prev.filter(m => m.id !== movie.id) : [toListMovie(movie), ...prev];
      saveStoredList(MY_LIST_KEY, next);
      showNotice(exists ? `Removed "${movie.title}" from My List` : `Added "${movie.title}" to My List`);
      return next;
    });
  };

  const upsertContinueWatching = (movie) => {
    if (!movie) return;
    setContinueWatching(prev => {
      const now = Date.now();
      const existing = prev.find(m => m.id === movie.id);
      const progress = Math.min(95, (existing?.progress || 8) + 12);
      const entry = { ...toListMovie(movie), progress, updatedAt: now };
      const next = [entry, ...prev.filter(m => m.id !== movie.id)].slice(0, 12);
      saveStoredList(CONTINUE_KEY, next);
      return next;
    });
  };

  const removeFromContinue = (movieId) => {
    setContinueWatching(prev => {
      const next = prev.filter(m => m.id !== movieId);
      saveStoredList(CONTINUE_KEY, next);
      return next;
    });
  };

  const handlePlay = (movie) => {
    if (!movie) return;
    setSelectedMovie(null);
    upsertContinueWatching(movie);
    setPlayingMovie(movie);
  };

  const handleSearch = (val) => {
    const next = val;
    const wasEmpty = !query.trim();
    setQuery(next);
    if (wasEmpty && next.trim()) {
      // reveal results when user starts searching
      setActiveSection('movies');
      requestAnimationFrame(() => {
        const target = document.getElementById('browse');
        if (target) {
          const top = target.getBoundingClientRect().top + window.scrollY - 100;
          window.scrollTo({ top, behavior: 'smooth' });
        }
      });
    }
  };

  // Live search (debounced)
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setSearchResults([]);
      setSearching(false);
      setSearchError(null);
      return;
    }
    let cancelled = false;
    setSearching(true);
    setSearchError(null);
    const t = setTimeout(async () => {
      try {
        const results = await searchMovies(q);
        if (!cancelled) setSearchResults(results);
      } catch (e) {
        console.error(e);
        if (!cancelled) {
          setSearchError('Search request failed. Showing available matches.');
          setSearchResults([]);
        }
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 350);
    return () => { cancelled = true; clearTimeout(t); };
  }, [query]);

  const handleOpen = (movie) => setSelectedMovie(movie);

  const handleNavigate = (id) => {
    setActiveSection(id);
    const map = { home: 'home', movies: 'browse', new: 'new', top: 'top-rated', mylist: 'mylist' };
    const target = document.getElementById(map[id] || id);
    if (target) {
      const offset = 80;
      const top = target.getBoundingClientRect().top + window.scrollY - offset;
      window.scrollTo({ top: Math.max(top, 0), behavior: 'smooth' });
    }
  };

  const handleGenreSelect = (name) => {
    setActiveFilter(name);
    setQuery('');
    const target = document.getElementById('browse');
    if (target) {
      const top = target.getBoundingClientRect().top + window.scrollY - 90;
      window.scrollTo({ top, behavior: 'smooth' });
    }
  };

  const filters = ['All', 'Action', 'Drama', 'Comedy', 'Crime', 'Adventure', 'Thriller', 'Sci-Fi', 'Horror', 'Romance'];

  return (
    <div className="app">
      <Navbar
        onSearch={handleSearch}
        searchValue={query}
        onNavigate={handleNavigate}
        activeSection={activeSection}
      />

      {heroMovie ? (
        <Hero
          movie={heroMovie}
          onPlay={handlePlay}
          onMore={handleOpen}
          slides={heroSlides}
          activeIndex={Math.min(heroIndex, Math.max(0, heroSlides.length - 1))}
          onSelectSlide={setHeroIndex}
          onToggleList={toggleMyList}
          isInList={isInList}
        />
      ) : (
        <section className="hero" id="home" style={{minHeight: '60vh', alignItems:'center'}}>
          <div className="container">
            <div className="hero-content">
              <div className="hero-badge"><span className="dot"></span>Seenema</div>
              <h1 className="hero-title">LOADING MOVIES...</h1>
              <p className="hero-desc">{loading ? 'Loading titles...' : (error || 'No data available.')}</p>
            </div>
          </div>
        </section>
      )}

      <section className="section" id="browse">
        <div className="container">
          <div className="section-header">
            <div>
              <h2 className="section-title">
                {query ? `Results for "${query}"` : (activeFilter === 'All' ? 'Browse Movies' : `${activeFilter} Movies`)}
              </h2>
              <p className="section-sub">
                {loading ? 'Loading titles...' : (query ? (searching ? `Searching for "${query}"...` : `${filteredMovies.length} title${filteredMovies.length === 1 ? '' : 's'} found${searchError ? ' (local results)' : ''}`) : 'Explore our collection')}
              </p>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {filters.map(f => (
                <button
                  key={f}
                  className={`pill ${activeFilter === f ? 'active' : ''}`}
                  onClick={() => { setActiveFilter(f); setLibraryCount(60); }}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          {error && !loading ? (
            <div className="empty-state">
              <h3>Could not load titles</h3>
              <p>{error}</p>
              <p style={{marginTop: 10, fontSize: '0.85rem'}}>Check your internet connection and refresh.</p>
            </div>
          ) : filteredMovies.length > 0 ? (
            <div className="row-scroll">
              {filteredMovies.map((m, i) => (
                <MovieCard key={m.id} movie={m} onOpen={handleOpen} badge={i === 0 && activeFilter === 'All' && !query ? 'TOP 10' : null} />
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <h3>{loading ? 'Loading...' : (searching ? 'Searching...' : 'No results found')}</h3>
              <p>{loading ? 'Loading titles...' : (searching ? `Looking up "${query}".` : 'Try a different title or genre.')}</p>
              {searchError ? <p style={{marginTop: 8, fontSize: '0.85rem'}}>{searchError}</p> : null}
            </div>
          )}
        </div>
      </section>

      {continueWatching.length > 0 && (
        <section className="section" id="continue">
          <div className="container">
            <div className="section-header">
              <div>
                <h2 className="section-title">Continue Watching</h2>
                <p className="section-sub">Pick up where you left off</p>
              </div>
            </div>
            <div className="row-scroll continue-row">
              {continueWatching.map((m) => (
                <article className="movie-card continue-card" key={m.id} onClick={() => handlePlay(m)} role="button" tabIndex={0}
                  onKeyDown={(e) => { if (e.key === 'Enter') handlePlay(m); }}>
                  <div className="card-poster">
                    <img src={m.backdrop || m.poster} alt={`${m.title} poster`} loading="lazy" />
                    <div className="card-overlay">
                      <div className="play-circle"><IconPlay /></div>
                    </div>
                    <button className="card-remove" aria-label={`Remove ${m.title} from Continue Watching`} title="Remove"
                      onClick={(e) => { e.stopPropagation(); removeFromContinue(m.id); }}>×</button>
                    <div className="progress-bar"><div className="progress-fill" style={{width: `${m.progress || 10}%`}}></div></div>
                  </div>
                  <div className="card-info">
                    <h3 className="card-title" title={m.title}>{m.title}</h3>
                    <div className="card-meta">
                      <span>{m.progress || 10}% watched</span>
                      <span className="dot-sep">●</span>
                      <span>{m.year || ''}</span>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      <section className="section" id="mylist">
        <div className="container">
          <div className="section-header">
            <div>
              <h2 className="section-title">My List</h2>
              <p className="section-sub">Titles you saved to watch later</p>
            </div>
          </div>
          {myList.length > 0 ? (
            <div className="row-scroll">
              {myList.map((m) => (
                <MovieCard key={m.id} movie={m} onOpen={handleOpen} badge={null} />
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <h3>Your list is empty</h3>
              <p>Add movies and shows to keep track of what you want to watch.</p>
            </div>
          )}
        </div>
      </section>

      <MovieRow id="trending" title="Trending Now" subtitle="What everyone is watching right now" movies={trending} onOpen={handleOpen} badgeFor={(m, i) => i < 3 ? 'TOP 10' : null} />
      <MovieRow id="box-office" title="Box Office Hits" subtitle="Big titles people are watching" movies={boxOfficePicks} onOpen={handleOpen} />
      <MovieRow id="action" title="Action" subtitle="High-energy picks" movies={(genreBuckets['Action'] || []).slice(0, 18)} onOpen={handleOpen} />
      <MovieRow id="comedy" title="Comedy" subtitle="Laugh-out-loud favorites" movies={(genreBuckets['Comedy'] || []).slice(0, 18)} onOpen={handleOpen} />

      <FeaturedBanner movie={featuredPick} onPlay={handlePlay} onMore={handleOpen} onToggleList={toggleMyList} isInList={isInList} />

      <MovieRow id="new" title="New Releases" subtitle="Fresh picks, just added" movies={newReleases} onOpen={handleOpen} badgeFor={(m) => Number(m.year) >= 2024 ? 'NEW' : null} />
      <MovieRow id="top-rated" title="Top Rated" subtitle="Critically acclaimed favorites" movies={topRated} onOpen={handleOpen} />
      <MovieRow id="drama" title="Drama" subtitle="Powerful stories" movies={(genreBuckets['Drama'] || []).slice(0, 18)} onOpen={handleOpen} />
      <MovieRow id="thriller" title="Thriller" subtitle="Edge-of-your-seat picks" movies={(genreBuckets['Thriller'] || []).slice(0, 18)} onOpen={handleOpen} />
      <MovieRow id="scifi" title="Sci-Fi" subtitle="Beyond the ordinary" movies={(genreBuckets['Sci-Fi'] || []).slice(0, 18)} onOpen={handleOpen} />
      <MovieRow id="horror" title="Horror" subtitle="Dark and chilling" movies={(genreBuckets['Horror'] || []).slice(0, 18)} onOpen={handleOpen} />
      <MovieRow id="romance" title="Romance" subtitle="Stories to fall for" movies={(genreBuckets['Romance'] || []).slice(0, 18)} onOpen={handleOpen} />
      <MovieRow id="animation" title="Animation" subtitle="For every age" movies={(genreBuckets['Animation'] || []).slice(0, 18)} onOpen={handleOpen} />
      <MovieRow id="crime" title="Crime" subtitle="Gritty and gripping" movies={(genreBuckets['Crime'] || []).slice(0, 18)} onOpen={handleOpen} />
      <MovieRow id="adventure" title="Adventure" subtitle="Big journeys, bigger stories" movies={(genreBuckets['Adventure'] || []).slice(0, 18)} onOpen={handleOpen} />

      <Genres genres={GENRES} onSelect={handleGenreSelect} />

      <section className="section" id="library">
        <div className="container">
          <div className="section-header">
            <div>
              <h2 className="section-title">Movie Library</h2>
              <p className="section-sub">{loading ? 'Loading titles...' : `A big collection to explore (${libraryMovies.length} titles)`}</p>
            </div>
          </div>
          {libraryMovies.length > 0 ? (
            <>
              <div className="movie-grid">
                {libraryMovies.slice(0, libraryCount).map((m) => (
                  <MovieCard key={`lib-${m.id}`} movie={m} onOpen={handleOpen} />
                ))}
              </div>
              {libraryCount < libraryMovies.length && (
                <div style={{display:'flex', justifyContent:'center', marginTop: 28}}>
                  <button className="btn btn-ghost" onClick={() => setLibraryCount(c => Math.min(c + 60, libraryMovies.length))}>
                    Show more movies
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="empty-state"><h3>{loading ? 'Loading library...' : 'No titles available'}</h3><p>{loading ? 'Please wait.' : 'Try refreshing the page.'}</p></div>
          )}
        </div>
      </section>

      {selectedMovie && (
        <MovieModal
          movie={selectedMovie}
          onClose={() => setSelectedMovie(null)}
          onPlay={handlePlay}
          onToggleList={toggleMyList}
          isInList={isInList}
        />
      )}

      {playingMovie && (
        <PlayerModal
          movie={playingMovie}
          onClose={() => setPlayingMovie(null)}
        />
      )}

      {notice && (
        <div style={{
          position: 'fixed',
          bottom: 28,
          left: '50%',
          transform: 'translateX(-50%)',
          background: 'rgba(30,32,40,0.96)',
          color: '#fff',
          padding: '14px 22px',
          borderRadius: 10,
          border: '1px solid rgba(255,255,255,0.1)',
          boxShadow: '0 10px 30px rgba(0,0,0,0.4)',
          zIndex: 3000,
          fontSize: '0.92rem',
          backdropFilter: 'blur(8px)'
        }}>
          {notice}
        </div>
      )}
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);
