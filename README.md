# DearMe

DearMe is a personal companion and reminder assistant. Reminder and task
commands are handled locally in the browser; ordinary chat replies use Groq
through a small local server so the API key is never sent to the browser.

## Run locally

1. Revoke any Groq key that has been shared in chat, then create a replacement.
2. Copy `.env.example` to `.env` and add the replacement as `GROQ_API_KEY`.
   Never put the key in browser code or commit `.env` to source control.
3. Run `npm start` and open <http://127.0.0.1:3000>.

You can optionally set `GROQ_MODEL` and `PORT`. The server binds to localhost.
Ordinary chat history is sent to Groq for replies; your profile and reminders
remain in browser storage. If the key is missing or Groq returns an error, the
chat displays the problem.
