# Student Reviewer

A document-based student reviewer system. Students upload a study file and review only what that file contains. The project has an Express + MySQL backend (in `backend/`) and a React frontend (in `frontend/`), organized with the MVC architecture from the project proposal.

**Last updated:** December 10, 2026

## Update log

| Date | Part | What changed |
| --- | --- | --- |
<<<<<<< Updated upstream
=======
| December 10, 2026 | Frontend | Added the file pages: My files (upload and list), the extracted text editor, the reviewer page with search, and the flip-card flashcard page. Every summary, key point, and flashcard shows its source. `api()` in `services/api.js` can now send files. The dashboard shows recent files. Works on phones. |
>>>>>>> Stashed changes
| December 9, 2026 | Backend | Added file upload (PDF, DOCX, PPTX, TXT), text extraction into sections, section correction, and the local reviewer generator (summary, key points, flashcards) with search that returns "Not found in the file". New routes: `/api/files/*` and `PUT /api/sections/:id`. Added `npm test`. Node.js 20 or newer is now required. |
| November 16, 2026 | Structure | Reorganized the repository into the MVC layout from the project proposal: `backend/` holds the Model, Controller, and routes, and `frontend/` holds the View. Files were only moved and their import paths updated. No feature, API endpoint, or npm command changed. |
| November 1, 2026 | Frontend | Added the React + Vite app in `frontend/`: Register page, Log in page, and a protected Dashboard connected to the backend auth API. `npm run dev` now starts the backend and frontend together. |
| October 28, 2026 | Backend | Added the MySQL database schema, the User model, and the AuthController (register, login, logout, profile) with JWT authentication and token revocation on logout. |

## Current status

| Part | Status | Last updated |
| --- | --- | --- |
| Backend: database, User model, auth API | Done | October 28, 2026 |
| Frontend: register, login, dashboard | Done | November 1, 2026 |
| Backend: file upload, text extraction, reviewer generator, search | Done | December 9, 2026 |
<<<<<<< Updated upstream
| Frontend: upload, reviewer, and flashcard pages | Not built yet | |
| Quiz, progress tracking, OCR, listen mode, offline mode | Not built yet | |
=======
| Frontend: upload, file list, text editor, reviewer, flashcards | Done | December 9, 2026 |
| Quiz, progress tracking, OCR, listen mode, offline mode (backend and frontend) | Not built yet | |
>>>>>>> Stashed changes

The database schema already defines questions and quiz attempts, but no routes use them yet.

## Project structure

The project follows the MVC (Model-View-Controller) architecture described in the proposal.

```text
application_group_3/
├── backend/                         Express REST API (Model + Controller)
│   ├── database/
│   │   ├── schema.sql               MySQL schema (one table per Model)
│   │   └── init.js                  setup script  ->  npm run db:init
│   ├── src/
│   │   ├── models/                  MODEL       User, StudyFile, Section, Flashcard,
│   │   │                                        TextExtractor (reads files), ReviewerGenerator (file-only rules)
│   │   ├── controllers/             CONTROLLER  AuthController, FileController, ReviewerController
│   │   ├── routes/                  REST endpoints that map URLs to controllers
│   │   ├── middleware/              request guards (JWT authentication) and file upload (multer)
│   │   ├── config/                  database connection pool
│   │   ├── app.js                   Express app setup
│   │   └── server.js                server entry point
│   ├── tests/                       QA tests for the file-only rule  ->  npm test
│   └── uploads/                     uploaded study files (created automatically, excluded from Git)
├── frontend/                        React + Vite app (View)
│   └── src/
│       ├── views/                   VIEW        Login, Register, Dashboard, Files, FileEditor, Reviewer, Flashcards
│       ├── components/              reusable interface pieces (AuthShell, AppShell, SectionEditor, SourceLabel, ...)
│       ├── hooks/                   useReviewer (loads the generated reviewer)
│       ├── utils/                   labels and formatting helpers
│       ├── context/                 session state shared by the views (AuthContext)
│       ├── services/                API client that calls the backend (api.js)
│       ├── App.jsx                  routes and access guards
│       ├── main.jsx                 app entry point
│       └── styles.css
├── .env.example                     backend settings template
├── package.json                     backend dependencies and scripts (also runs both apps)
├── LICENSE
└── README.md
```

### MVC mapping

| Layer | Folder | Role | Currently built |
| --- | --- | --- | --- |
| Model | `backend/src/models/`, `backend/database/` | Data and business rules | `User`, `StudyFile`, `Section`, `Flashcard`, `TextExtractor`, `ReviewerGenerator`, full database schema |
<<<<<<< Updated upstream
| View | `frontend/src/views/`, `frontend/src/components/` | What the student sees; no business logic | Register, Log in, Dashboard |
=======
| View | `frontend/src/views/`, `frontend/src/components/` | What the student sees; no business logic | Register, Log in, Dashboard, My files, text editor, Reviewer, Flashcards |
>>>>>>> Stashed changes
| Controller | `backend/src/controllers/`, `backend/src/routes/` | Receives requests, calls the Model, returns the result to the View | `AuthController`, `FileController`, `ReviewerController`; `/api/auth/*`, `/api/files/*`, `/api/sections/*` routes |

Request flow: a view calls the API through `frontend/src/services/api.js`, the route sends the request to a controller, the controller calls the model, and the model reads or writes MySQL. The controller returns JSON and the view displays it.

## Requirements

- Node.js 20 or newer and npm (the PDF reader needs Node.js 20)
- MySQL 8 or later, running and reachable with the credentials you configure below

## Quick start on Windows

Open PowerShell in the project root folder.

**1. Install the backend and frontend packages:**

```powershell
npm install
npm install --prefix frontend
```

**2. Configure the backend:**

```powershell
Copy-Item .env.example .env
```

Open `.env` and set `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, and `DB_NAME` for your MySQL server. The database user needs permission to create the database and tables. On Windows, use `DB_HOST=127.0.0.1` if `localhost` fails to connect.

Generate a unique JWT signing secret:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Copy the output into `.env` as the value of `JWT_SECRET`. Keep `.env` private; it is excluded from Git.

**3. Create the database tables (once per computer):**

```powershell
npm run db:init
```

**4. Start both apps with one command:**

```powershell
npm run dev
```

| App | Address |
| --- | --- |
| Backend API | http://localhost:5000 |
| Frontend | http://localhost:5173 |

Open http://localhost:5173, register an account, and you land on the dashboard. Leave the terminal open while you work.

Each teammate must start their own MySQL server (XAMPP, Laragon, or MySQL Installer) and create their own `.env`. The frontend uses port 5173 because the backend's `CLIENT_ORIGIN` setting allows that address.

## Backend

**Last updated:** December 9, 2026

An Express REST API backed by MySQL. It provides a health check; user registration, login, logout, and profile endpoints; file upload with text extraction; and the reviewer generator.

To run the backend alone, use `npm run dev:server` (with file watching) or `npm start`.

### Health check

Open `http://localhost:5000/api/health` in a browser or run:

```powershell
Invoke-RestMethod http://localhost:5000/api/health
```

Expected response:

```json
{"status":"ok"}
```

The root path `/` of the API is not a web page; it returns a JSON 404 response.

### API reference

Base URL: `http://localhost:5000`

All request and response bodies use JSON. Registration and login return a signed bearer token. The protected routes require this request header:

```text
Authorization: Bearer your_jwt_token
```

#### `POST /api/auth/register`

Create an account. Names must be 2-100 characters, emails must be valid, and passwords must be 8-72 characters.

Request:

```json
{
  "name": "Alex Student",
  "email": "alex@example.com",
  "password": "a-strong-password"
}
```

Success: `201 Created`

```json
{
  "message": "Registered successfully",
  "token": "your_jwt_token",
  "user": {
    "id": 1,
    "name": "Alex Student",
    "email": "alex@example.com",
    "createdAt": "2026-01-01T00:00:00.000Z"
  }
}
```

Common errors: `400` for invalid input; `409` if the email is already registered.

#### `POST /api/auth/login`

Request:

```json
{
  "email": "alex@example.com",
  "password": "a-strong-password"
}
```

Success: `200 OK`, returning a `token` and public `user` object. Common errors: `400` if email or password is missing; `401` if the credentials are invalid.

#### `GET /api/auth/me`

Return the currently authenticated user's public profile. Requires the bearer token header.

Success: `200 OK`

```json
{
  "user": {
    "id": 1,
    "name": "Alex Student",
    "email": "alex@example.com",
    "createdAt": "2026-01-01T00:00:00.000Z"
  }
}
```

#### `POST /api/auth/logout`

Revoke the current bearer token. Requires the bearer token header.

Success: `200 OK`

```json
{"message":"Logged out successfully"}
```

After logout, that token can no longer be used.

### Example: register and call a protected route (PowerShell)

```powershell
$body = @{
  name = "Alex Student"
  email = "alex@example.com"
  password = "a-strong-password"
} | ConvertTo-Json

$registered = Invoke-RestMethod `
  -Uri "http://localhost:5000/api/auth/register" `
  -Method Post `
  -ContentType "application/json" `
  -Body $body

$headers = @{ Authorization = "Bearer $($registered.token)" }
Invoke-RestMethod -Uri "http://localhost:5000/api/auth/me" -Headers $headers

Invoke-RestMethod `
  -Uri "http://localhost:5000/api/auth/logout" `
  -Method Post `
  -Headers $headers
```

Use an email address not already registered, or registration will return `409`.

### Files, sections, and the reviewer

All routes below require the bearer token header. A student can only see and change their own files; another student's file or section returns `404`.

**How the reviewer is built (file-only rule).** Everything runs on the local server with no internet and no outside AI. The generator in `backend/src/models/ReviewerGenerator.js` only copies sentences and phrases from the section it is working on. It finds definitions (`X is a ...`, `X refers to ...`, `Term: meaning`, `... is called X`), acronyms written out in the file (`Local Area Network (LAN)`), and important sentences scored by how often their words appear in the section. Before an item is saved, it is checked against the section text, and any item without a matching passage is discarded. Each flashcard has a `source` with its section and page (or slide) number. The same text always produces the same reviewer.

| Method | Route | What it does |
| --- | --- | --- |
| `POST` | `/api/files` | Upload one file and extract its text into sections |
| `GET` | `/api/files` | List the student's files |
| `GET` | `/api/files/:id` | One file with its extracted sections (the preview) |
| `DELETE` | `/api/files/:id` | Delete the file, its sections, and everything generated from it |
| `PUT` | `/api/sections/:id` | Correct a section's extracted text |
| `POST` | `/api/files/:id/generate` | Generate the summary, key points, and flashcards |
| `GET` | `/api/files/:id/reviewer` | Get the generated reviewer |
| `GET` | `/api/files/:id/search?q=term` | Find a term in the file |

#### `POST /api/files`

Send `multipart/form-data` with the file in a field named `file`. Supported types: PDF, DOCX, PPTX, and TXT, up to 20 MB (change with `MAX_UPLOAD_MB` in `.env`). The text is split into sections at the file's headings (Word heading styles or bold headings, larger PDF text, one section per PowerPoint slide including speaker notes). Repeated PDF headers, footers, and page numbers are removed.

Success: `201 Created` with `file` (status `extracted`) and its `sections` (`id`, `position`, `heading`, `pageNumber`, `content`). `pageNumber` is the PDF page or the slide number; it is `null` for DOCX and TXT.

Common errors: `400` no file or more than one file; `413` file too large; `415` unsupported type; `422` the file is damaged, password-protected, a fake of its extension, or has no selectable text (a scanned PDF; OCR is not built yet).

#### `PUT /api/sections/:id`

Request: `{ "content": "corrected text", "heading": "optional new heading or null" }`. Content is required, up to 16,000 characters.

If the reviewer was already generated, that section's summary, key points, and flashcards are removed and the file goes back to status `extracted`, so old content made from the uncorrected text is never shown. Generate again after correcting.

#### `POST /api/files/:id/generate`

Builds the reviewer for every section and replaces any earlier one. The file's status becomes `generated`. Returns the same body as `GET /api/files/:id/reviewer`.

#### `GET /api/files/:id/reviewer`

```json
{
  "file": { "id": 1, "originalName": "cells.docx", "fileType": "docx", "status": "generated", "sectionCount": 2, "uploadedAt": "..." },
  "sections": [
    {
      "id": 5, "fileId": 1, "position": 1, "heading": "Lesson 1: The Cell", "pageNumber": null,
      "summary": "The cell is the basic unit of life. A group of similar cells that work together is called a tissue.",
      "keyPoints": ["All living organisms are made up of one or more cells.", "Tissues combine to form organs."]
    }
  ],
  "flashcards": [
    { "id": 9, "type": "definition", "front": "Tissue", "back": "A group of similar cells that work together.",
      "source": { "sectionId": 5, "heading": "Lesson 1: The Cell", "pageNumber": null } },
    { "id": 10, "type": "term", "front": "DNA", "back": "Deoxyribonucleic Acid", "source": { "...": "..." } },
    { "id": 11, "type": "fact", "front": "Robert Hooke first observed cells in _____ using a simple microscope.", "back": "1665", "source": { "...": "..." } }
  ]
}
```

Flashcard types: `definition` (front: term, back: meaning), `term` (front: acronym, back: full name), and `fact` (front: a sentence from the file with a blank, back: the missing word).

Returns `409` if the reviewer has not been generated yet, or a section was corrected after it was generated.

#### `GET /api/files/:id/search?q=term`

Case-insensitive, whole-word search (a singular word also finds its plural) through the file's headings and text. Works before generating too.

Found: `200 OK` with `found: true`, `totalMatches`, `sectionCount`, up to 50 `matches` (`sectionId`, `heading`, `pageNumber`, `matchCount`, `snippets`), and up to 50 `flashcards` that mention the term.

Not in the file: `200 OK`

```json
{ "query": "photosynthesis", "found": false, "message": "Not found in the file", "matches": [], "flashcards": [] }
```

### Example: upload, generate, and search (PowerShell)

PowerShell 7 or newer is needed for `-Form`. `$headers` comes from the register example above.

```powershell
$file = Invoke-RestMethod -Uri "http://localhost:5000/api/files" -Method Post -Headers $headers `
  -Form @{ file = Get-Item ".\handout.pdf" }
$id = $file.file.id

Invoke-RestMethod -Uri "http://localhost:5000/api/files/$id/generate" -Method Post -Headers $headers
Invoke-RestMethod -Uri "http://localhost:5000/api/files/$id/search?q=photosynthesis" -Headers $headers
```

In Postman, choose Body → form-data, set the key to `file`, and change its type from Text to File.

## Frontend

**Last updated:** December 9, 2026

A React app built with Vite, in the `frontend/` folder. It talks to the backend through `http://localhost:5000/api`. To use a different address, copy `frontend\.env.example` to `frontend\.env` and change `VITE_API_URL`.

### Pages

| Page | Path | Access |
| --- | --- | --- |
| Register | `/register` | Logged-out visitors |
| Log in | `/login` | Logged-out visitors |
| Dashboard | `/dashboard` | Logged-in students only |
| My files (upload and file list) | `/files` | Logged-in students only |
| Extracted text editor | `/files/:id` | Logged-in students only |
| Reviewer (summary, key points, search) | `/files/:id/reviewer` | Logged-in students only |
| Flashcards | `/files/:id/flashcards` | Logged-in students only |

The session token is kept in the browser, so a page refresh keeps you logged in. Log out revokes the token on the server.

### How a student uses the file pages

1. **My files:** choose or drop a PDF, DOCX, PPTX, or TXT file and press **Upload and read file**. The file list below shows each file's status, with **Delete** (it asks to confirm first).
2. **Extracted text editor:** the file is split into sections. Open a section to correct its heading or text, then **Save changes**. **Generate reviewer** is disabled while there are unsaved edits.
3. **Reviewer:** each section's summary and key points. Every summary and key point has a **Source** label with the section heading and the page (PDF) or slide (PPTX); click it to open that section's text. The search box shows where a term appears, or "Not found in the file".
4. **Flashcards:** tap a card (or press **Flip**) to see the answer, then **Next**. Filter by definitions, acronyms, or facts, or shuffle. Each card shows its source. On a phone, the Back, Flip, and Next buttons stay at the bottom of the screen.

If a section is corrected after the reviewer was generated, the reviewer and flashcards pages ask the student to generate again, so old content made from the uncorrected text is never shown.

### How the frontend talks to the backend

Views never write URLs or call `fetch`. They use `api()` and the `fileApi` helpers in `frontend/src/services/api.js`. `api()` sends a plain object as JSON and a `FormData` object as a file upload (the browser sets the multipart header itself). It throws an `Error` with `.status`, `.code`, and `.fieldErrors` when a request fails.

### Run the frontend alone

Start the backend first, then:

```powershell
npm run dev:client
```

## Available npm scripts

**Project root**

| Command | Description |
| --- | --- |
| `npm install` | Install the backend dependencies |
| `npm install --prefix frontend` | Install the frontend dependencies |
| `npm run db:init` | Create the configured database and tables from `backend/database/schema.sql` |
| `npm test` | Run the QA tests for text extraction and the file-only reviewer rules (no database needed) |
| `npm run dev` | Run the backend and frontend together |
| `npm run dev:server` | Run only the backend, with Node's file watcher |
| `npm run dev:client` | Run only the frontend |
| `npm start` | Run the backend normally |

**Frontend (`frontend/`)**

| Command | Description |
| --- | --- |
| `npm run build` | Build the app for production |

## Troubleshooting

- **`ECONNREFUSED` on port 3306, or "Cannot connect to MySQL":** Start MySQL and check the database host and port in `.env`. On Windows, try `DB_HOST=127.0.0.1`.
- **MySQL access denied:** Check `DB_USER` and `DB_PASSWORD`; ensure the user can connect and create the database.
- **JWT secret configuration error:** Set a unique `JWT_SECRET` in `.env`.
- **`EADDRINUSE` on port 5000:** Another process is using the API port. Stop that server or set a different `PORT` in `.env`.
- **`{"message":"Not found"}` at `http://localhost:5000/`:** The backend has no homepage. Open the frontend at http://localhost:5173 instead, or use `/api/health`.
- **`'vite' is not recognized`:** The frontend packages are not installed. Run `npm install --prefix frontend`.
- **`'concurrently' is not recognized`:** Run `npm install` in the project root.
- **"Cannot reach the server" on the login page:** The backend is not running, or it is not on port 5000.
- **`422` "No selectable text was found in this PDF":** The PDF is a scan or a photo. Scanned file reading (OCR) is not built yet; use a PDF with selectable text.
- **Extracted sections are split in the wrong places:** Correct the text with `PUT /api/sections/:id`. Using Word heading styles (Heading 1, Heading 2) in DOCX files gives the cleanest sections.
- **`SyntaxError` or `Cannot find module 'pdfjs-dist/...'` when uploading a PDF:** Update to Node.js 20 or newer and run `npm install` again.
- **CORS error in the browser console:** The frontend must run on port 5173, or `CLIENT_ORIGIN` in `.env` must match the address in your browser. Restart the backend after changing `.env`.

## License

MIT. See the `LICENSE` file.
