
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { promisify } = require('util');
const { execFile } = require('child_process');

// Load username and password from an env file
function loadEnvFile() {
    const envPaths = [
        '.env',
        'login_credentials.env',
        'login_creadentials.env'
    ].map(filename => path.join(__dirname, filename));

    for (const envPath of envPaths) {
        if (!fs.existsSync(envPath)) continue;

        const contents = fs.readFileSync(envPath, 'utf8');

        for (const rawLine of contents.split(/\r?\n/)) {
            const line = rawLine.trim();

            if (!line || line.startsWith('#')) continue;

            const equalsAt = line.indexOf('=');
            if (equalsAt < 1) continue;

            const key = line.slice(0, equalsAt).trim();
            let value = line.slice(equalsAt + 1).trim();

            if (
                (value.startsWith('"') && value.endsWith('"')) ||
                (value.startsWith("'") && value.endsWith("'"))
            ) {
                value = value.slice(1, -1);
            }

            if (!Object.prototype.hasOwnProperty.call(process.env, key)) {
                process.env[key] = value;
            }
        }
    }
}

loadEnvFile();

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const BACKEND = path.join(__dirname, 'backend.exe');
const USER_STORE = path.join(__dirname, 'users.json');
const SECTION_DATA_FILES = {
    CY1A: path.join(__dirname, 'students.txt'),
    IY1A: path.join(__dirname, 'students_IY1A.txt')
};
const USERNAME_PATTERN = /^[a-z0-9._-]{3,32}$/;
const scrypt = promisify(crypto.scrypt);

const SESSION_COOKIE = 'student_record_session';
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

const sessions = new Map();

const CONTENT_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.ico': 'image/x-icon'
};

// Send JSON response
function sendJson(res, status, data) {
    res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store'
    });

    res.end(JSON.stringify(data));
}

// Read POST request body
function readBody(req) {
    return new Promise((resolve, reject) => {
        let body = '';
        let tooLarge = false;

        req.on('data', chunk => {
            if (tooLarge) return;

            body += chunk.toString('utf8');

            if (Buffer.byteLength(body, 'utf8') > 1024 * 1024) {
                tooLarge = true;
                reject(new Error('Request body too large'));
                req.destroy();
            }
        });

        req.on('end', () => {
            if (tooLarge) return;

            try {
                resolve(JSON.parse(body || '{}'));
            } catch {
                reject(new Error('Invalid JSON request'));
            }
        });

        req.on('error', reject);
    });
}

// Get login session
function getSession(req) {
    const cookieHeader = req.headers.cookie || '';

    const cookie = cookieHeader
        .split(';')
        .map(part => part.trim())
        .find(part => part.startsWith(SESSION_COOKIE + '='));

    if (!cookie) return null;

    const token = cookie.slice(SESSION_COOKIE.length + 1);
    const session = sessions.get(token);

    if (!session) return null;

    if (session.expiresAt <= Date.now()) {
        sessions.delete(token);
        return null;
    }

    return token;
}

// Secure credential comparison
function matchesCredential(candidate, expected) {
    const candidateBuffer = Buffer.from(candidate, 'utf8');
    const expectedBuffer = Buffer.from(expected, 'utf8');

    return candidateBuffer.length === expectedBuffer.length &&
        crypto.timingSafeEqual(candidateBuffer, expectedBuffer);
}

function readRegisteredUsers() {
    let contents;

    try {
        contents = fs.readFileSync(USER_STORE, 'utf8');
    } catch (err) {
        if (err.code === 'ENOENT') return [];
        throw err;
    }

    const users = JSON.parse(contents);

    if (
        !Array.isArray(users) ||
        !users.every(user =>
            user &&
            typeof user.username === 'string' &&
            USERNAME_PATTERN.test(user.username) &&
            typeof user.salt === 'string' &&
            /^[a-f0-9]{32}$/i.test(user.salt) &&
            typeof user.hash === 'string' &&
            /^[a-f0-9]{128}$/i.test(user.hash)
        )
    ) {
        throw new Error('Registered user store has an invalid format.');
    }

    return users;
}

function writeRegisteredUsers(users) {
    const tempPath = `${USER_STORE}.${process.pid}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(users, null, 2), {
        encoding: 'utf8',
        mode: 0o600
    });
    fs.renameSync(tempPath, USER_STORE);
}

async function matchesRegisteredPassword(candidate, user) {
    const expectedHash = Buffer.from(user.hash, 'hex');
    const candidateHash = await scrypt(
        candidate,
        Buffer.from(user.salt, 'hex'),
        expectedHash.length
    );

    return crypto.timingSafeEqual(candidateHash, expectedHash);
}

// Run C backend
function runBackend(args, dataFile) {
    return new Promise((resolve, reject) => {

        if (!fs.existsSync(BACKEND)) {
            return reject(
                new Error('backend.exe was not found in the project folder.')
            );
        }

        execFile(
            BACKEND,
            args,
            {
                cwd: __dirname,
                env: Object.assign({}, process.env, {
                    STUDENT_DATA_FILE: dataFile
                })
            },
            (error, stdout, stderr) => {

                const lines = (stdout || '')
                    .split(/\r?\n/)
                    .filter(line => line.length > 0);

                if (error && !stdout) {
                    return reject(
                        new Error(stderr || error.message)
                    );
                }

                resolve(lines);
            }
        );
    });
}

function getSection(url, body) {
    const requestedSection = body && body.section
        ? String(body.section)
        : url.searchParams.get('section') || 'CY1A';

    if (!Object.prototype.hasOwnProperty.call(SECTION_DATA_FILES, requestedSection)) {
        return null;
    }

    return {
        dataFile: SECTION_DATA_FILES[requestedSection]
    };
}

// Check backend errors
function hasBackendError(lines) {
    return lines.some(line => line.startsWith('ERROR|'));
}

// Handle API requests
async function handleApi(req, res, url) {

    try {

        // REGISTER A LOGIN ACCOUNT
        if (
            req.method === 'POST' &&
            url.pathname === '/api/register'
        ) {
            const body = await readBody(req);
            const username = String(body.username || '').trim().toLowerCase();
            const password = String(body.password || '');

            if (!USERNAME_PATTERN.test(username)) {
                return sendJson(res, 400, {
                    error: 'Username must be 3–32 characters using letters, numbers, dots, underscores or hyphens.'
                });
            }

            if (
                password.length < 12 ||
                Buffer.byteLength(password, 'utf8') > 256
            ) {
                return sendJson(res, 400, {
                    error: 'Password must be at least 12 characters and no more than 256 UTF-8 bytes.'
                });
            }

            const users = readRegisteredUsers();
            const configuredUsername = String(process.env.GMU_USERNAME || '')
                .trim()
                .toLowerCase();

            if (
                username === configuredUsername ||
                users.some(user => user.username === username)
            ) {
                return sendJson(res, 409, {
                    error: 'That username is already in use.'
                });
            }

            const salt = crypto.randomBytes(16);
            const hash = await scrypt(password, salt, 64);
            const currentUsers = readRegisteredUsers();

            if (
                username === configuredUsername ||
                currentUsers.some(user => user.username === username)
            ) {
                return sendJson(res, 409, {
                    error: 'That username is already in use.'
                });
            }

            currentUsers.push({
                username,
                salt: salt.toString('hex'),
                hash: hash.toString('hex')
            });

            writeRegisteredUsers(currentUsers);

            return sendJson(res, 201, {
                success: true,
                message: 'Account created. You can now sign in.'
            });
        }

        // LOGIN
        if (
            req.method === 'POST' &&
            url.pathname === '/api/login'
        ) {
            const body = await readBody(req);
            const suppliedUsername = String(body.username || '');
            const suppliedPassword = String(body.password || '');
            const configuredUsername = process.env.GMU_USERNAME;
            const configuredPassword = process.env.GMU_PASSWORD;
            const users = readRegisteredUsers();

            if (
                (!configuredUsername || !configuredPassword) &&
                users.length === 0
            ) {
                return sendJson(res, 503, {
                    error: 'No login account is configured yet. Create an account on this page or configure GMU_USERNAME and GMU_PASSWORD.'
                });
            }

            const configuredLogin = Boolean(
                configuredUsername &&
                configuredPassword &&
                matchesCredential(suppliedUsername, configuredUsername) &&
                matchesCredential(suppliedPassword, configuredPassword)
            );
            const registeredUser = users.find(
                user => user.username === suppliedUsername.trim().toLowerCase()
            );
            const registeredLogin = Boolean(
                registeredUser &&
                await matchesRegisteredPassword(suppliedPassword, registeredUser)
            );

            if (!configuredLogin && !registeredLogin) {
                return sendJson(res, 401, {
                    error: 'Incorrect username or password.'
                });
            }

            // Remove expired sessions
            for (const [token, session] of sessions) {
                if (session.expiresAt <= Date.now()) {
                    sessions.delete(token);
                }
            }

            // Create login session
            const token = crypto.randomBytes(32).toString('hex');

            sessions.set(token, {
                expiresAt: Date.now() + SESSION_TTL_MS
            });

            const secure = req.socket.encrypted ? '; Secure' : '';

            res.setHeader(
                'Set-Cookie',
                `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL_MS / 1000}${secure}`
            );

            return sendJson(res, 200, {
                success: true
            });
        }

        // CHECK SESSION
        if (
            req.method === 'GET' &&
            url.pathname === '/api/session'
        ) {

            return sendJson(res, 200, {
                authenticated: Boolean(getSession(req))
            });
        }

        // LOGOUT
        if (
            req.method === 'POST' &&
            url.pathname === '/api/logout'
        ) {

            const token = getSession(req);

            if (token) {
                sessions.delete(token);
            }

            res.setHeader(
                'Set-Cookie',
                `${SESSION_COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`
            );

            return sendJson(res, 200, {
                success: true
            });
        }

        // Require login for student APIs
        if (!getSession(req)) {
            return sendJson(res, 401, {
                error: 'Please sign in to continue.'
            });
        }

        // GET ALL STUDENTS
        if (
            req.method === 'GET' &&
            url.pathname === '/api/students'
        ) {
            const section = getSection(url);

            if (!section) {
                return sendJson(res, 400, {
                    error: 'Section must be CY1A or IY1A.'
                });
            }

            const lines = await runBackend(['list'], section.dataFile);

            return sendJson(res, 200, {
                lines
            });
        }

        // ADD STUDENT
        if (
            req.method === 'POST' &&
            url.pathname === '/api/students'
        ) {

            const body = await readBody(req);
            const section = getSection(url, body);

            if (!section) {
                return sendJson(res, 400, {
                    error: 'Section must be CY1A or IY1A.'
                });
            }

            const marks = Array.isArray(body.marks)
                ? body.marks.map(String)
                : [];
            const usn = String(body.usn ?? '');

            if (!/^[A-Za-z0-9]{11}$/.test(usn)) {
                return sendJson(res, 400, {
                    error: 'USN must be exactly 11 letters and numbers.'
                });
            }

            const args = [
                'add',
                usn.toUpperCase(),
                String(body.name ?? ''),
                ...marks
            ];

            const lines = await runBackend(args, section.dataFile);

            if (hasBackendError(lines)) {
                return sendJson(res, 400, {
                    error: lines[0].split('|')[1] || 'Could not add student.',
                    lines
                });
            }

            return sendJson(res, 200, {
                lines
            });
        }

        // DELETE STUDENT
        const deleteMatch = url.pathname.match(
            /^\/api\/students\/([^/]+)$/
        );

        if (
            req.method === 'DELETE' &&
            deleteMatch
        ) {
            const usn = deleteMatch[1];
            const section = getSection(url);

            if (!section) {
                return sendJson(res, 400, {
                    error: 'Section must be CY1A or IY1A.'
                });
            }

            if (!/^[A-Za-z0-9]{11}$/.test(usn)) {
                return sendJson(res, 400, {
                    error: 'USN must be exactly 11 letters and numbers.'
                });
            }

            const lines = await runBackend(
                ['delete', usn.toUpperCase()],
                section.dataFile
            );

            if (hasBackendError(lines)) {
                return sendJson(res, 400, {
                    error: lines[0].split('|')[1] || 'Could not delete student.',
                    lines
                });
            }

            return sendJson(res, 200, {
                success: true,
                message: 'Student deleted successfully',
                lines
            });
        }

        // SEARCH STUDENTS
        if (
            req.method === 'GET' &&
            url.pathname === '/api/search'
        ) {
            const section = getSection(url);

            if (!section) {
                return sendJson(res, 400, {
                    error: 'Section must be CY1A or IY1A.'
                });
            }

            const command =
                url.searchParams.get('type') === 'name'
                    ? 'search_name'
                    : 'search_usn';

            const query = url.searchParams.get('q') || '';

            const lines = await runBackend(
                [command, query],
                section.dataFile
            );

            return sendJson(res, 200, {
                lines
            });
        }

        // STUDENT STATISTICS
        if (
            req.method === 'GET' &&
            url.pathname === '/api/stats'
        ) {
            const section = getSection(url);

            if (!section) {
                return sendJson(res, 400, {
                    error: 'Section must be CY1A or IY1A.'
                });
            }

            const lines = await runBackend(['stats'], section.dataFile);

            return sendJson(res, 200, {
                lines
            });
        }

        // API ROUTE NOT FOUND
        return sendJson(res, 404, {
            error: 'API route not found'
        });

    } catch (err) {

        console.error('API Error:', err);

        if (!res.headersSent) {
            sendJson(res, 500, {
                error: 'Server error: ' + err.message
            });
        }
    }
}

// Serve HTML, CSS and JavaScript
function serveStatic(req, res, url) {

    const authenticated = Boolean(getSession(req));

    let requestedPath;

    try {
        requestedPath = decodeURIComponent(url.pathname);
    } catch {
        res.writeHead(400);
        return res.end('Invalid URL');
    }

    if (requestedPath === '/') {

        res.writeHead(302, {
            Location: authenticated ? '/index.html' : '/login.html',
            'Cache-Control': 'no-store'
        });

        return res.end();
    }

    if (requestedPath === '/index.html' && !authenticated) {

        requestedPath = '/login.html';

    } else if (requestedPath === '/login.html' && authenticated) {

        res.writeHead(302, {
            Location: '/index.html',
            'Cache-Control': 'no-store'
        });

        return res.end();
    }

    const fullPath = path.resolve(
        PUBLIC_DIR,
        '.' + requestedPath
    );

    // Prevent accessing files outside public folder
    if (
        fullPath !== PUBLIC_DIR &&
        !fullPath.startsWith(PUBLIC_DIR + path.sep)
    ) {

        res.writeHead(403);
        return res.end('Forbidden');
    }

    fs.readFile(fullPath, (err, data) => {

        if (err) {

            console.log('File not found:', fullPath);

            res.writeHead(404, {
                'Content-Type': 'text/plain; charset=utf-8'
            });

            return res.end(
                'File not found: ' + requestedPath
            );
        }

        const ext = path.extname(fullPath).toLowerCase();

        const headers = {
            'Content-Type':
                CONTENT_TYPES[ext] || 'application/octet-stream'
        };

        if (
            requestedPath === '/index.html' ||
            requestedPath === '/login.html'
        ) {
            headers['Cache-Control'] = 'no-store';
        }

        res.writeHead(200, headers);

        res.end(data);
    });
}

// CREATE SERVER
const server = http.createServer((req, res) => {

    const url = new URL(
        req.url,
        `http://localhost:${PORT}`
    );

    console.log(req.method, url.pathname);

    if (url.pathname.startsWith('/api/')) {
        handleApi(req, res, url);
    } else {
        serveStatic(req, res, url);
    }
});

// CHECK PUBLIC FOLDER
console.log('Public folder:', PUBLIC_DIR);

console.log(
    'index.html exists:',
    fs.existsSync(path.join(PUBLIC_DIR, 'index.html'))
);

if (!process.env.GMU_USERNAME || !process.env.GMU_PASSWORD) {
    console.warn(
        'WARNING: No starter login is configured. Users can create accounts from the sign-in page.'
    );
}

// START SERVER
server.listen(PORT, () => {

    console.log('================================');
    console.log('STUDENT MANAGEMENT SYSTEM');
    console.log(`Server running at http://localhost:${PORT}`);
    console.log('Delete API: DELETE /api/students/:usn');
    console.log('================================');

});

// HANDLE SERVER ERRORS
server.on('error', err => {

    if (err.code === 'EADDRINUSE') {
        console.error(`Port ${PORT} is already in use.`);
        console.error(
            'Stop the other server using Ctrl+C in its terminal, then run this server again.'
        );
    } else {
        console.error('Server error:', err.message);
    }
});
