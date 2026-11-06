const CONTACT = 'commontsuw@gmail.com'

export default function PrivacyPage() {
  return (
    <main className="page privacy">
      <p className="back">
        <a href="./">← Plumpen</a>
      </p>
      <h1>Privacy policy</h1>
      <p className="updated">Last updated: October 30, 2026</p>

      <p className="ai-note">
        This policy was written with the help of AI (Claude) and reviewed by the
        developer. If anything here is unclear, please get in touch.
      </p>

      <h2>The short version</h2>
      <p>
        Plumpen runs AI models on your own device. Your conversations stay on
        your device. We do not sell any data, and the only thing we ever receive
        is a report you choose to send us.
      </p>

      <h2>What Plumpen collects</h2>
      <p>
        Nothing automatically. Plumpen has no accounts, no analytics, no
        advertising and no tracking of any kind.
      </p>

      <h2>Your conversations</h2>
      <p>
        Everything you type and every reply the model writes is processed on
        your own device. Your chat history is saved only on that device (in the
        app's local storage) so you can come back to it. It is not sent to
        us or to anyone else, unless you choose to include a reply in a report.
        Deleting a conversation or uninstalling the app
        removes it.
      </p>

      <h2>Reporting a reply</h2>
      <p>
        If a reply is offensive or harmful, you can tap Report and send us a
        short form. A report contains the category and details you enter, the
        text of that reply if you choose to include it, the model's name, the
        app version and the device type (for example Android). It does not
        include your name, your email address, an account or device ID, or the
        rest of the chat, and we do not store your IP address with it. So we
        usually cannot tell who sent a report, or delete one on request, unless
        you can describe it to us.
      </p>
      <p>
        We use reports only to look into problems and improve Plumpen's
        safeguards. Reports are received and stored using Cloudflare, which
        handles network details such as IP addresses to deliver them, as
        described in{' '}
        <a href="https://www.cloudflare.com/privacypolicy/">
          Cloudflare's privacy policy
        </a>
        . Please don't include personal information in the details.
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
        Plumpen does not knowingly collect information from children. Reports
        do not ask for anyone's identity or age.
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
