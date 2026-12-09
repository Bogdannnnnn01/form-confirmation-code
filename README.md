# form-confirmation-code

Give every **Google Forms** response a private **confirmation code** that people look up with a key only they know, so they can prove they filled in the form. It's built on Google Sheets and Apps Script, with nothing to host.

![The web app: type your private key, see your confirmation code](docs/screenshot.png)

*The two screens of the web app, with a made-up key and code. The interface text is in Romanian (see [Language](#language)).*

## How it works

1. **The form asks for a private key.** Each person types a key they make up, e.g. `ABC#k7m2q9`.
2. **Each response gets a code.** When the form is submitted, the script writes a random 8-character code (e.g. `K7M2Q9PX`) on that response's row.
3. **The person looks it up.** They open the web app, type their key and see their code, which they send to the person in charge.

## Setup

1. **Paste the script.** In the form's response spreadsheet: **Extensions → Apps Script**, then paste [`Code.gs`](Code.gs).
   - The response sheet must be named `RaspunsuriFormular`.
   - The key question must be named `CheieProprie`.
   - Both names are constants at the top of the file if you want others.
2. **Add the trigger.** **Triggers → Add trigger:** function `onFormSubmit`, event source *From spreadsheet*, event type *On form submit*.
3. **Deploy.** **Deploy → New deployment → Web app**, executing as *Me*. Access: *Anyone*, or only your organization.
4. **Share the link.** Put the web app link in the form's confirmation message. A ready text is in [`form-messages-ro.txt`](form-messages-ro.txt).

### Recommended: validate the key in the form

On the key question, use **Response validation → Regular expression → Matches**:

```
^[A-Za-z]{2,10}[^A-Za-z0-9\s][A-Za-z0-9]{6,}$
```

That is 2–10 letters (e.g. an acronym), one symbol, then at least 6 random letters or digits. Six random characters give over 2 billion combinations, against 10,000 for a 4-digit PIN.

## Protections

- **The right row:** the code goes on the row of *this* response (`e.range`), so two people submitting at the same second can't swap or lose codes. A script lock guards adding the code column.
- **Safe random codes:** codes come from a secure random source (`Utilities.getUuid()`), with no look-alike characters (no `I`, `O`, `0`, `1`) and no bias.
- **Slowed guessing:** after 20 wrong keys in 10 minutes, lookups pause for 10 minutes. The web app can't tell visitors apart, so the pause applies to everyone.
- **Shared keys show nothing:** a key chosen by more than one person shows no code, since it could be someone else's. The person is asked to contact whoever is in charge.

## Limits

- **Keys are stored as typed** in the spreadsheet, readable by its editors. Tell people not to use personal data or a real password. The included form text says so.
- **The pause affects everyone:** someone who deliberately types wrong keys can pause lookups for everyone for 10 minutes at a time.
- **Proof of a response, not of identity:** whoever knows a key sees its code.

## Language

The web app's text and the form messages are in **Romanian**. To translate, edit the strings in `doGet` in `Code.gs`. A Romanian setup guide is in [`CITESTE-MA.txt`](CITESTE-MA.txt).

## License

[MIT](LICENSE)
