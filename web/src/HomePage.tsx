import mascot from './assets/mascot.png'

// Set `href` once a download exists; buttons without one show "Coming soon".
const downloads: { label: string; href?: string }[] = [
  { label: 'Desktop (macOS)' },
  { label: 'Google Play', href: 'https://play.google.com/store/apps/details?id=com.plumpen.ai'},
  { label: 'App Store' },
]

export default function HomePage() {
  return (
    <main className="page home">
      <img className="mascot" src={mascot} alt="Plumpen, a round pink bird" />
      <h1>Plumpen</h1>
      <p className="tagline">
        A simple and silly LLM wrapper, built on{' '}
        <a href="https://llama.app">llama.cpp</a>
      </p>

      <div className="downloads">
        {downloads.map(({ label, href }) =>
          href ? (
            <a key={label} className="download" href={href}>
              {label}
            </a>
          ) : (
            <span key={label} className="download soon" aria-disabled="true">
              {label}
              <small>Coming soon</small>
            </span>
          ),
        )}
      </div>

      <footer>
        <a href="./privacy.html">Privacy policy</a>
      </footer>
    </main>
  )
}
