const CONTACT = 'commontsuw@gmail.com'

export default function PrivacyPage() {
  return (
    <main className="page privacy">
      <p className="back">
        <a href="./">← Plumpen</a>
      </p>
      <h1>Privacy policy</h1>
      <p className="updated">Last updated: October 20, 2026</p>

      <p className="ai-note">
        This policy was written with the help of AI (Claude) and reviewed by the
        developer. If anything here is unclear, please get in touch.
      </p>

      <h2>The short version</h2>
      <p>
        Plumpen runs AI models on your own device. Your conversations stay on
        your device. We do not collect, store or sell any of your data.
      </p>

      <h2>What Plumpen collects</h2>
      <p>
        Nothing. Plumpen has no accounts, no analytics, no advertising and no
        tracking of any kind.
      </p>

      <h2>Your conversations</h2>
      <p>
        Everything you type and every reply the model writes is processed on
        your own device. Your chat history is saved only on that device (in the
        app's local storage) so you can come back to it. It is never sent to
        us or to anyone else. Deleting a conversation or uninstalling the app
        removes it.
      </p>

      <h2>Downloading models</h2>
      <p>
        To work, Plumpen needs a model file, which is downloaded from{' '}
        <a href="https://huggingface.co">Hugging Face</a>. Like any website,
        Hugging Face can see that download request (for example your IP
        address). That is covered by{' '}
        <a href="https://huggingface.co/privacy">Hugging Face's privacy policy</a>
        , not this one. Once a model is downloaded, chatting needs no internet
        connection.
      </p>

      <h2>This website</h2>
      <p>
        plumpen.app uses no cookies and no analytics. It is hosted by
        Cloudflare, which may keep standard technical logs (such as IP
        addresses) to run and protect the site.
      </p>

      <h2>Children</h2>
      <p>
        Plumpen does not knowingly collect information from anyone, including
        children, because it does not collect information at all.
      </p>

      <h2>Changes to this policy</h2>
      <p>
        If this policy changes, the new version will be posted on this page
        with a new "last updated" date.
      </p>

      <h2>Contact</h2>
      <p>
        Questions? Email <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
      </p>
    </main>
  )
}
