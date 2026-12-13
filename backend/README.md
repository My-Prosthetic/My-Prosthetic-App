<p align="center"><a href="https://laravel.com" target="_blank"><img src="https://raw.githubusercontent.com/laravel/art/master/logo-lockup/5%20SVG/2%20CMYK/1%20Full%20Color/laravel-logolockup-cmyk-red.svg" width="400" alt="Laravel Logo"></a></p>

<p align="center">
<a href="https://github.com/laravel/framework/actions"><img src="https://github.com/laravel/framework/workflows/tests/badge.svg" alt="Build Status"></a>
<a href="https://packagist.org/packages/laravel/framework"><img src="https://img.shields.io/packagist/dt/laravel/framework" alt="Total Downloads"></a>
<a href="https://packagist.org/packages/laravel/framework"><img src="https://img.shields.io/packagist/v/laravel/framework" alt="Latest Stable Version"></a>
<a href="https://packagist.org/packages/laravel/framework"><img src="https://img.shields.io/packagist/l/laravel/framework" alt="License"></a>
</p>

## Authentication

The backend uses Laravel Sanctum for two explicit authentication flows:

| Endpoint | Client | Authentication result |
| --- | --- | --- |
| `POST /api/register` | Mobile application | Creates a `patient` account and returns a long-lived Bearer token |
| `POST /api/login` | Mobile application | Verifies a `patient` account and returns a long-lived Bearer token |
| `POST /api/web/login` | Specialist SPA | Creates a cookie-based session for a `prosthetist`; no token is returned |
| `GET /api/profile` | Mobile or SPA | Requires `auth:sanctum` and returns the authenticated user |
| `POST /api/logout` | Mobile application | Revokes only the current Personal Access Token |
| `POST /api/web/logout` | Specialist SPA | Invalidates the current session and rotates its CSRF token |

Public registration always creates a `patient`. The `role` field is rejected in the
request and cannot be used to create a specialist or administrator account.

### Mobile client

Registration and login accept `name`, `email`, `password`, and an optional
`device_name`. Registration also requires `password_confirmation`.

Send the returned token with every protected request:

```http
Authorization: Bearer <personal-access-token>
Accept: application/json
```

The token is returned only by a successful registration or mobile login. A mobile
logout revokes the token used for that request.

### Specialist SPA

The browser must use the API origin `http://localhost:8080` and the frontend origin
`http://localhost:5173` in the local Docker setup. The SPA flow is:

1. Request `GET /sanctum/csrf-cookie` with credentials enabled.
2. Submit `POST /api/web/login` with the session cookies and the decoded `X-XSRF-TOKEN`
	header.
3. Send the session cookie and `credentials: 'include'` with `GET /api/profile` and other
	stateful requests.
4. Submit `POST /api/web/logout` with the session cookies and CSRF header when the
	 specialist signs out.

For example, a browser client using `fetch` must enable credentials on each request:

```js
await fetch('http://localhost:8080/sanctum/csrf-cookie', {
	credentials: 'include',
});

await fetch('http://localhost:8080/api/web/login', {
	method: 'POST',
	credentials: 'include',
	headers: {
		'Accept': 'application/json',
		'Content-Type': 'application/json',
		'X-XSRF-TOKEN': decodedXsrfCookieValue,
	},
	body: JSON.stringify({
		email: 'prosthetist@example.com',
		password: 'password',
	}),
});
```

### Environment

Set these values in the backend environment and replace the local origins in
production with the exact HTTPS origins used by the deployed SPA:

```dotenv
CORS_ALLOWED_ORIGINS=http://localhost:5173
SANCTUM_STATEFUL_DOMAINS=localhost:5173,127.0.0.1:5173
SANCTUM_EXPIRATION=null
SESSION_DOMAIN=null
SESSION_SECURE_COOKIE=false
SESSION_SAME_SITE=lax
SESSION_HTTP_ONLY=true
AUTH_LOGIN_RATE_LIMIT=5
```

`SANCTUM_STATEFUL_DOMAINS` contains hosts with optional ports and never includes a
scheme. `SESSION_DOMAIN` must not contain a port. Do not configure a wildcard CORS
origin while `supports_credentials` is enabled. Production must use HTTPS and
`SESSION_SECURE_COOKIE=true`.

Authentication failures use this JSON shape and return HTTP `401`:

```json
{
	"message": "The provided credentials are invalid.",
	"errors": {
		"email": ["The provided credentials are invalid."]
	}
}
```

The specialist session flow currently establishes the Sanctum session foundation.
TOTP/2FA is intentionally a separate ticket, but it is required before the
specialist panel can be exposed in production under NFR-02.01 and FR-01.14.

## Wallet entries

Authenticated patients can synchronize funding entries through the mobile API:

| Endpoint | Method | Payload/result |
| --- | --- | --- |
| `/api/wallet-entries` | `GET` | Lists entries owned by the authenticated patient |
| `/api/wallet-entries` | `POST` | Creates an entry from required UUID `goal_id`, `source`, integer `amount`, ISO-8601 `date`, and optional `note` |

The `amount` is stored in the smallest currency unit used by the mobile app (for
example, PLN grosze: `125000` represents `1250.00 PLN`). Supported sources are
`family`, `fundraiser`, `grant`, `savings`, and `other`.

Prosthetists receive `403` on both endpoints, whatever their grant covers; the
wallet is never shared.

Run the focused authentication tests from this directory with:

```bash
php artisan test --filter=AuthenticationTest
```

## User identities

Users have UUID primary keys, and every reference to a user (`sessions`,
`personal_access_tokens`, `wallet_entries`, `prostheses`, `user_shares`) uses a
UUID column. Registration, login, and profile responses keep their field names,
but clients must treat `id` as an opaque string. New tables that reference users
must use `foreignUuid()` (or `uuidMorphs()` for polymorphic owners).

The schema used UUIDs before the first deployment, so no data conversion exists.
After pulling this change, rebuild your local database:

```bash
php artisan migrate:fresh --seed
```

## Sharing persistence

`UserShare` is the pivot between a patient and a prosthetist: one current
directional share per pair, identified by its own UUID, with a JSON `permissions`
column that describes exactly what the specialist was selected to see:

```json
{ "medical_history": true, "prostheses": ["<uuid>"], "incidents": ["<uuid>"] }
```

The column is cast to the `App\ValueObjects\SharePermissions` value object.
Missing keys default to an empty selection, IDs are normalized to unique
lowercase UUIDs, and unknown keys or malformed values are rejected before they
reach the database. `SharePermissions::none()` is a valid share that selects
nothing. Selections are independent: a prosthesis does not imply its incidents,
and a selection never grants access to records the patient does not own.

Relations on `User`:

| Relation | Returns |
|---|---|
| `sharedSpecialists()` | Specialists a patient shares data with (`belongsToMany`) |
| `sharedPatients()` | Patients sharing data with a specialist (`belongsToMany`) |
| `grantedShares()` / `receivedShares()` | The `UserShare` records themselves (`hasMany`) |

On the `belongsToMany` relations the share is available as `$user->share`, with
cast permissions. `UserShare` also exposes `patient` and `specialist`.

Create a share with `$patient->sharedSpecialists()->attach($specialist, ['permissions' => $permissions])`,
replace the selection with `updateExistingPivot()` or by updating `permissions`
on the share, and revoke it with `detach()` or by deleting the share. Only
`permissions` is mass assignable; participants are fixed when the share is created.

The database rejects missing participants or permissions and duplicate pairs,
and permanently deleting either participant cascades to their shares. A user
cannot share with themselves: the model rejects it on every driver, and
PostgreSQL also enforces it with the `user_shares_distinct_participants` CHECK
constraint.

The model itself does not check roles or record ownership; the sharing
endpoints below validate both.

Run the focused persistence checks from this directory:

```bash
php vendor/bin/phpunit tests/Feature/UserShareTest.php tests/Unit/SharePermissionsTest.php
```

## Sharing API

Authenticated patients find prosthetists and manage which information each one
may see through the mobile API. Every endpoint requires `auth:sanctum` and is
available to patients only; prosthetists and administrators receive `403`.

| Endpoint | Method | Payload/result |
| --- | --- | --- |
| `/api/specialists/search?q=…&page=…` | `GET` | Lists matching prosthetists as `{ id, name }`, 20 per page |
| `/api/shares` | `GET` | Lists the patient's current grants, ordered by specialist name |
| `/api/shares` | `POST` | Creates a grant from a prosthetist's UUID `specialist_id` and `permissions`; `201`, or `409` if one already exists |
| `/api/shares/{specialist}` | `PUT` | Replaces the `permissions` of the grant for that prosthetist; `404` if there is none |
| `/api/shares/{specialist}` | `DELETE` | Revokes (permanently deletes) the grant for that prosthetist; `204`, or `404` if there is none |

A grant is addressed by the prosthetist's user id; a patient has at most one
grant per prosthetist. Grants are responses like:

```json
{
	"specialist": { "id": "<uuid>", "name": "Jan Kowalski" },
	"permissions": { "medical_history": true, "prostheses": ["<uuid>"], "incidents": [] },
	"created_at": "<ISO-8601>",
	"updated_at": "<ISO-8601>"
}
```

`permissions` is required and is an object; missing keys mean "not selected",
so `{}` is a valid grant that shares nothing. `medical_history` is a boolean,
`prostheses` is a list of UUIDs of the patient's own, non-deleted prostheses,
and `incidents` must be absent or empty until incident sharing is supported.
Unknown keys or malformed values return `422`. `PUT` replaces the whole
selection; narrowing it to nothing keeps the grant, and only `DELETE` revokes it.
What a grant lets a prosthetist read is described in
[Prosthetist access to patient records](#prosthetist-access-to-patient-records).

### Specialist search

`q` is required, 3 to 100 characters after trimming, with at most 5 words. A
prosthetist matches when every word appears in their name, in any order,
ignoring letter case and Polish diacritics (`pawelka`, `Pawełka` and `PAWEŁKA`
are equivalent). `%` and `_` are matched literally. The whole query also
matches a prosthetist's **Specialist Code** exactly, ignoring case, spaces,
hyphens, and `O`/`I`/`L` typed for `0`/`1`. Results never include patients,
emails or codes, and are ordered by name, 20 per page. `page` is optional and
starts at 1; `links.next` is the URL of the next page, or `null` on the last
one. The endpoint allows `SPECIALIST_SEARCH_RATE_LIMIT` requests per minute per
user (30 by default).

Every prosthetist gets a unique 8-character Specialist Code (Crockford base32,
without `I`, `L`, `O` and `U`) when the account is created. It appears as
`specialist_code` in the prosthetist's own profile, login and registration
responses, and is `null` for other roles.

Run the focused sharing API tests from this directory:

```bash
php vendor/bin/phpunit tests/Feature/SpecialistSearchTest.php tests/Feature/SpecialistCodeTest.php tests/Feature/ShareApiTest.php tests/Unit/SpecialistCodeTest.php
```

## Prosthetist access to patient records

| Endpoint | Method | Payload/result |
| --- | --- | --- |
| `/api/patients/{patient}/prostheses` | `GET` | Lists the prostheses the caller may see, ordered by name; may be empty |
| `/api/patients/{patient}/prostheses/{prosthesis}` | `GET` | Returns one prosthesis |

Both require `auth:sanctum`. The patient sees all of their non-deleted
prostheses; a prosthetist sees only the non-deleted ones selected in the
patient's current grant. The grant is checked on every request, so narrowing or
revoking it takes effect on the next read. The list is not paginated.

Each prosthesis has `id`, `name`, `side`, `limb_type`, `amputation_level`,
`start_date`, `replacement_date`, `description`, `created_at`, `updated_at`, and
`components`, ordered by `installed_at`. `start_date` and `replacement_date` are
calendar dates (`YYYY-MM-DD`) or `null`; `description` is encrypted at rest.
Each component has `id`, `type`, `name`, `manufacturer`, `model`,
`serial_number`, `is_test_socket`, `is_historical`, `installed_at`,
`replacement_at`, `warranty_until`, and `description`; `description` is
encrypted at rest.

Every refusal is the same `403`, whether the record does not exist, belongs to
someone else, is deleted, or is not shared, so clients must not expect `404`
for a missing record. Unauthenticated requests receive `401`.

Run the focused access tests from this directory:

```bash
php vendor/bin/phpunit tests/Feature/PatientProsthesisAccessTest.php
```

## Specialist notes

| Endpoint | Method | Payload/result |
| --- | --- | --- |
| `/api/patients/{patient}/notes` | `GET` | Lists the notes the caller may see, newest first, 20 per page; optional `type` filter |
| `/api/patients/{patient}/notes` | `POST` | Adds a note from required `type` (`technical_note` or `recommendation`) and `content` (up to 5000 characters) |
| `/api/patients/{patient}/notes/{specialistNote}` | `PUT` | Corrects the note from required `content` |

A prosthetist holding a grant from the patient adds notes of both kinds. The
patient reads their recommendations; a prosthetist reads their own notes, and
every note of the patient when the grant covers the medical history. The author
corrects their note while they hold a grant: the replaced text is kept as a
revision and `edited_at` is set. Every refusal is the same `403`.

Each note has `id`, `type`, `content`, `author` (`id` and `name`, or `null` once
the author's account is deleted), `created_at`, `updated_at`, and `edited_at`.
The list is cursor-paginated: follow `links.next` until it is `null`. Note text
and revisions are encrypted at rest.

`php artisan db:seed` adds the prosthetist `demo.prosthetist@example.com`
(password `password`) with a grant from `prosthesis.patient@example.com` and
four notes, one of them corrected.

Run the focused tests from this directory:

```bash
php artisan test --filter=SpecialistNote
```

## Incident log persistence

An `Incident` belongs to one of the patient's prostheses and may point to one of
its components.

| Relation | Returns |
|---|---|
| `User::incidents()` | The patient's incidents across all prostheses (`hasManyThrough`) |
| `Prosthesis::incidents()` / `Component::incidents()` | Incidents of that equipment (`hasMany`) |
| `Incident::attachments()` | Files and Folders attached to the incident (`hasMany`) |

`type`, `activity`, `intensity`, `description` and `pain_point` are encrypted
with `APP_KEY`, so they cannot be filtered or sorted in SQL. Losing `APP_KEY`
loses this data; rotate it only through `APP_PREVIOUS_KEYS`. `pain_point` is
cast to the `App\ValueObjects\PainPoint` value object (`x` and `y` between 0 and
1, and a socket `view`).

Incidents are soft-deleted and stay hidden while their prosthesis is
soft-deleted. Permanently deleting a component sets `component_id` to `null`, and
deleting the patient cascades to incidents. Foreign keys are not mass
assignable. The Sync checks that the component belongs to the same prosthesis
and that the intensity is between 1 and 10.

```bash
php artisan test --filter=IncidentTest
```

## Attachments persistence

An `Attachment` is a file or a Folder (`kind`) of one patient, returned by
`User::attachments()`. It sits in one of four places: the patient's own files,
a prosthesis, a component of that prosthesis, or an incident of that prosthesis.
`parent_id` points to the Folder that holds it. `user_id`, `prosthesis_id`,
`component_id`, `incident_id` and `parent_id` are foreign keys: deleting the
patient, or permanently deleting the prosthesis, component, incident or Folder,
deletes its Attachments. On PostgreSQL the CHECK constraint `attachments_place`
accepts only the four places.

`name` is encrypted with `APP_KEY`. Attachments are soft-deleted, and
soft-deleting a prosthesis, component or incident leaves its Attachments visible.

```bash
php artisan test --filter=AttachmentTest
```

## Measurement card persistence

A `Measurement` records the stump of one limb at `measured_at`; the limb is its
`side` (`left`, `right`) and `limb_type` (`upper`, `lower`). Each
`MeasurementLevel` holds a label (`level`, shown as L1 to L5), `distance_cm` from
the stump tip and `circumference_cm`. Both tables use UUID keys.

| Relation | Returns |
|---|---|
| `User::measurements()` | The patient's measurement card (`hasMany`) |
| `Measurement::levels()` | The measurement's levels ordered by `level` (`hasMany`) |

`circumference_cm` is encrypted with `APP_KEY` by the `AsEncryptedFloat` cast and
read as a float. Losing `APP_KEY` loses this data; rotate it only through
`APP_PREVIOUS_KEYS`. Within one measurement each `level` and each `distance_cm`
is unique.

Measurements are soft-deleted and keep their levels. Deleting the patient
cascades to their measurements, deleted ones included, and to all levels. Foreign
keys are not mass assignable: create measurements through `User::measurements()`
and levels through `Measurement::levels()`.

`php artisan db:seed` adds six measurements of the left lower limb, with three
levels each, for `prosthesis.patient@example.com`.

```bash
php artisan test --filter=MeasurementTest
```

## Sync

The mobile app keeps its own database and exchanges changes with the cloud
through one endpoint.

| Endpoint | Method | Payload/result |
| --- | --- | --- |
| `/api/sync` | `POST` | Saves the device's changes and returns what the device has not seen yet, with a new `cursor` |

It requires `auth:sanctum` and is available to patients only; prosthetists and
administrators receive `403`. A request carries the last `cursor` the device
received and its changed records, grouped by collection:

```json
{
	"cursor": 41,
	"changes": {
		"prostheses": [
			{
				"id": "<uuid>",
				"name": "Running leg",
				"side": "left",
				"limb_type": "lower",
				"amputation_level": "transtibial",
				"created_at": "2026-11-30T08:00:00.300Z",
				"updated_at": "2026-11-30T09:00:00.300Z",
				"deleted_at": null
			}
		],
		"components": [],
		"incidents": [],
		"attachments": [],
		"medical_profile": null,
		"conditions": [],
		"medications": [],
		"measurements": []
	}
}
```

The response has the same shape:

```json
{ "data": { "cursor": 42, "changes": { "prostheses": [], "components": [], "incidents": [], "attachments": [], "medical_profile": null, "conditions": [], "medications": [], "measurements": [] } } }
```

Every record has its UUID `id` and `updated_at`, and every record except a
measurement has `created_at`. Moments are UTC with milliseconds
(`YYYY-MM-DDTHH:MM:SS.mmmZ`), calendar dates are `YYYY-MM-DD`, and a deleted
record is sent with `deleted_at` set. The medical profile is a single
object or `null`, and is never deleted. A measurement carries its `levels`; a
winning change replaces them. Field names and rules follow `SyncRequest`.

**Conflicts (Last Write Wins).** A device's change is saved when its
`updated_at` is strictly later than the cloud's. On an earlier time the cloud
keeps its version and returns it in the response, so the device can overwrite
its copy. On a tie the cloud keeps its version, which the device already has. A
time later than the server's clock is stored as the server's current time and
returned too.

**Cursor.** Send the `cursor` from the last response; `null` returns every
record of the patient, deleted ones included. Each Sync that saves something
raises the patient's counter, and the response lists the records changed since
the sent `cursor` by other Syncs.

**Attachments.** Each record in `attachments` describes a file or a Folder:

| Field | Value |
| --- | --- |
| `kind` | `file` or `folder` |
| `name` | 1 to 120 characters |
| `extension` | `.` and 1 to 12 letters or digits, or `null` |
| `category` | `image`, `video`, `pdf`, `model`, `audio` or `document` for a file; `null` for a Folder |
| `mime_type` | Up to 255 characters, or `null` |
| `size` | Bytes, `0` or more, or `null` |
| `prosthesis_id`, `component_id`, `incident_id` | The place, as below |
| `parent_id` | The Folder that holds the record, or `null` |

| Place | `prosthesis_id` | `component_id` | `incident_id` |
| --- | --- | --- | --- |
| The patient's own files | `null` | `null` | `null` |
| A prosthesis | set | `null` | `null` |
| A component | set | set | `null` |
| An incident | set | `null` | set |

The component or incident must belong to that prosthesis, and `parent_id` must
name a Folder of the patient in the same place, deleted Folders included. A
Folder comes before its contents in the list. A stored record keeps its `kind`.
Records in one Folder may share a name. A file's Content travels separately,
through the endpoints in [Attachment Content](#attachment-content).

**Prosthesis image.** A prosthesis carries `image_ref`: `null`, `icon:<key>`
for a built-in icon (lowercase letters, digits, `_` or `-`), or
`attachment:<uuid>` for an Attachment. The reference is stored as sent, so the
Attachment may arrive in a later Sync.

The whole Sync runs in one transaction. An invalid record, or a reference to a
record the patient does not own, returns `422` with the field's path (for
example `changes.components.3.prosthesis_id`) and saves nothing. Syncs of one
patient run one after another. A request carries at most `SYNC_MAX_RECORDS`
records (1000 by default), and a patient may send `SYNC_RATE_LIMIT` requests per
minute (30 by default).

Run the focused sync tests from this directory:

```bash
php artisan test tests/Feature/SyncApiTest.php tests/Unit/LastWriteWinsTest.php
```

## Attachment Content

The Content of a file travels outside the Sync. The app uploads it after the
Sync that stored the file's record, and another device downloads it.

| Endpoint | Method | Payload/result |
| --- | --- | --- |
| `/api/attachments/{attachment}/file` | `POST` | Multipart field `file`; queues the Content for encryption |
| `/api/attachments/{attachment}/file` | `GET` | The decrypted Content as a download |

Both require `auth:sanctum` and serve only the patient who owns the Attachment.
Any other caller, and an id that does not exist, receives `403`.

| Upload response | When |
| --- | --- |
| `202` | The Content is in a temporary folder and a queued job will encrypt it |
| `409` | The record is a Folder or deleted, or its Content was already received |
| `422` | `file` is missing or larger than `ATTACHMENT_MAX_SIZE_MB` (100 by default) |
| `429` | The patient sent more than `ATTACHMENT_RATE_LIMIT` uploads in a minute (30 by default) |

| Download response | When |
| --- | --- |
| `200` | The Content under the file's name and extension (`Content-Disposition: attachment`), with `Content-Type` from `mime_type` or `application/octet-stream`, and `X-Content-Type-Options: nosniff` |
| `409` | The record is a Folder or deleted, or the job has not encrypted its Content yet |

Content is stored on the private `local` disk under `attachments/<patient id>/`,
named by the Attachment's id and encrypted in 64 KiB chunks (libsodium
secretstream) with a key derived from `APP_KEY`. A download decrypts it while
streaming, and Content encrypted under a key listed in `APP_PREVIOUS_KEYS` still
opens. Losing `APP_KEY` loses every file: back it up and change it only through
`APP_PREVIOUS_KEYS`.

When a Sync deletes a file, a queued job deletes its Content after the Sync
commits; the record then takes a new upload if a later Sync restores it.
Deleting the account (`DELETE /api/account`) deletes the patient's Attachments
and their Content.

```bash
php artisan test --filter='AttachmentContentTest|ProcessAttachmentContentTest'
```

## Background jobs

Queued jobs encrypt uploaded Attachment Content and delete the Content of
deleted files (`QUEUE_CONNECTION=database`). The scheduler starts a queue worker
every minute; the worker stops when the queue is empty or after 50 seconds, and
no second worker starts while one is running. A worker that is killed keeps its
lock in the cache for up to 10 minutes.

In production one cron line runs the scheduler:

```cron
* * * * * cd <path to backend> && php artisan schedule:run >> /dev/null 2>&1
```

Locally the `scheduler` service of `docker-compose.yml` runs it; without Docker,
run `php artisan schedule:work`.

A processing job that fails three times marks its Attachment `failed` and keeps
the upload. List failed jobs with `php artisan queue:failed`, fix the cause, then
run `php artisan queue:retry all`.

PHP on the server must accept the upload limit: `upload_max_filesize` equal to
`ATTACHMENT_MAX_SIZE_MB` and `post_max_size` a little above it. The local Docker
setup uses `100M` and `105M` (`docker/php/uploads.ini`) and nginx
`client_max_body_size 105M`. A larger file gets `422` on `file`; a larger request
body gets `413`.

## About Laravel

Laravel is a web application framework with expressive, elegant syntax. We believe development must be an enjoyable and creative experience to be truly fulfilling. Laravel takes the pain out of development by easing common tasks used in many web projects, such as:

- [Simple, fast routing engine](https://laravel.com/docs/routing).
- [Powerful dependency injection container](https://laravel.com/docs/container).
- Multiple back-ends for [session](https://laravel.com/docs/session) and [cache](https://laravel.com/docs/cache) storage.
- Expressive, intuitive [database ORM](https://laravel.com/docs/eloquent).
- Database agnostic [schema migrations](https://laravel.com/docs/migrations).
- [Robust background job processing](https://laravel.com/docs/queues).
- [Real-time event broadcasting](https://laravel.com/docs/broadcasting).

Laravel is accessible, powerful, and provides tools required for large, robust applications.

## Learning Laravel

Laravel has the most extensive and thorough [documentation](https://laravel.com/docs) and video tutorial library of all modern web application frameworks, making it a breeze to get started with the framework.

In addition, [Laracasts](https://laracasts.com) contains thousands of video tutorials on a range of topics including Laravel, modern PHP, unit testing, and JavaScript. Boost your skills by digging into our comprehensive video library.

You can also watch bite-sized lessons with real-world projects on [Laravel Learn](https://laravel.com/learn), where you will be guided through building a Laravel application from scratch while learning PHP fundamentals.

## Agentic Development

Laravel's predictable structure and conventions make it ideal for AI coding agents like Claude Code, Cursor, and GitHub Copilot. Install [Laravel Boost](https://laravel.com/docs/ai) to supercharge your AI workflow:

```bash
composer require laravel/boost --dev

php artisan boost:install
```

Boost provides your agent 15+ tools and skills that help agents build Laravel applications while following best practices.

## Contributing

Thank you for considering contributing to the Laravel framework! The contribution guide can be found in the [Laravel documentation](https://laravel.com/docs/contributions).

## Code of Conduct

In order to ensure that the Laravel community is welcoming to all, please review and abide by the [Code of Conduct](https://laravel.com/docs/contributions#code-of-conduct).

## Security Vulnerabilities

If you discover a security vulnerability within Laravel, please send an e-mail to Taylor Otwell via [taylor@laravel.com](mailto:taylor@laravel.com). All security vulnerabilities will be promptly addressed.

## License

The Laravel framework is open-sourced software licensed under the [MIT license](https://opensource.org/licenses/MIT).
