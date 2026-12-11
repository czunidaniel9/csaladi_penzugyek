'use strict';

const express = require('express');
const path = require('node:path');
const vercelConfig = require('./vercel.json');

const app = express();
const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

app.disable('x-powered-by');
app.set('trust proxy', 1);

// Render környezetben az alkalmazás publikus URL-je.
if (
    !process.env.FINANCE_APP_ORIGIN &&
    process.env.RENDER_EXTERNAL_URL
) {
    process.env.FINANCE_APP_ORIGIN =
        process.env.RENDER_EXTERNAL_URL.replace(/\/+$/, '');
}

// Meglévő API-függvények betöltése.
const bankSandbox = require('./api/bank-sandbox.js');
const gmailOAuthCallback = require('./api/gmail-oauth-callback.js');
const gmailToken = require('./api/gmail-token.js');

// Az eredeti Vercel biztonsági fejlécek megtartása.
const securityHeaders =
    vercelConfig.headers.find(
        rule => rule.source === '/:path*'
    )?.headers || [];

app.use((req, res, next) => {
    for (const header of securityHeaders) {
        res.setHeader(header.key, header.value);
    }

    next();
});

// Render Health Check.
app.get('/health', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');

    res.status(200).json({
        status: 'ok'
    });
});

// API-kérések méretkorlátozása.
const apiBodyParser = express.text({
    type: '*/*',
    limit: 24000
});

// Eredeti és visszafelé kompatibilis API-útvonalak.
const routes = {
    'bank-sandbox': bankSandbox,
    'gmail-oauth-callback': gmailOAuthCallback,
    'gmail-token': gmailToken
};

for (const [name, handler] of Object.entries(routes)) {
    const paths = [
        `/api/${name}`,
        `/.netlify/functions/${name}`
    ];

    for (const routePath of paths) {
        app.all(
            routePath,
            apiBodyParser,
            (req, res, next) => {
                res.setHeader('Cache-Control', 'no-store');

                Promise.resolve(handler(req, res))
                    .catch(next);
            }
        );
    }
}

// Ismeretlen API-végpontok.
app.use(
    ['/api', '/.netlify/functions'],
    (req, res) => {
        res.status(404).json({
            error: 'Ismeretlen API-végpont.'
        });
    }
);

// Statikus fájlok és gyorsítótárazás.
const noStoreFiles = new Set([
    'index.html',
    'release.json',
    'privacy.html',
    'terms.html',
    'offline.html',
    'sw-v09.js'
]);

app.use(express.static(PUBLIC_DIR, {
    index: 'index.html',
    dotfiles: 'deny',
    etag: true,
    lastModified: true,

    setHeaders(res, filePath) {
        const fileName = path.basename(filePath);
        const relativePath = path
            .relative(PUBLIC_DIR, filePath)
            .split(path.sep)
            .join('/');

        if (noStoreFiles.has(fileName)) {
            res.setHeader(
                'Cache-Control',
                'no-store'
            );
        } else if (relativePath.startsWith('ocr-v6/')) {
            res.setHeader(
                'Cache-Control',
                'public, max-age=31536000, immutable'
            );
        } else if (
            /\.(js|css|webmanifest)$/i.test(fileName)
        ) {
            res.setHeader(
                'Cache-Control',
                'no-cache'
            );
        } else {
            res.setHeader(
                'Cache-Control',
                'public, max-age=3600'
            );
        }
    }
}));

// Nem létező útvonalak.
app.use((req, res) => {
    res.status(404).json({
        error: 'Az oldal nem található.'
    });
});

// Központi hibakezelés.
app.use((err, req, res, next) => {
    if (res.headersSent) {
        return next(err);
    }

    res.setHeader('Cache-Control', 'no-store');

    if (
        err.type === 'entity.too.large' ||
        err.status === 413
    ) {
        return res.status(413).json({
            error: 'A kérés mérete túl nagy.'
        });
    }

    if (err.status === 400) {
        return res.status(400).json({
            error: 'Érvénytelen kérés.'
        });
    }

    console.error('Szerverhiba:', err.name);

    res.status(500).json({
        error: 'Belső szerverhiba.'
    });
});

// Render-kompatibilis szerverindítás.
const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(
        `Családi pénzügyek szerver elindult: ${PORT}`
    );
});

// Szabályos leállítás.
function shutdown() {
    server.close(() => {
        process.exit(0);
    });

    setTimeout(() => {
        process.exit(1);
    }, 10000).unref();
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);