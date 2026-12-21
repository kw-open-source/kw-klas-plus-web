import type { NextApiRequest, NextApiResponse } from 'next';

// Keep public requests independent of KLAS cookies and the WebView's origin.
export default async function notices(req: NextApiRequest, res: NextApiResponse) {
    if (req.method !== 'GET') return res.setHeader('Allow', 'GET').status(405).end();
    const { resource, q, boards, category, cursor, pinned, limit } = req.query;
    const path = resource === 'boards' ? 'boards' : q ? 'notices/search' : 'notices';
    const url = new URL('https://klasplus-notice.yuntae.in/v1/' + path);
    for (const [name, value] of Object.entries({ q, boards, category, cursor, pinned, limit })) {
        if (typeof value === 'string' && value) url.searchParams.set(name, value);
    }
    try {
        // Workers requires a compatibility flag for 'error'. Treat 3xx as an upstream failure below.
        const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(12000) });
        if (!response.ok) return res.status(response.status === 400 ? 400 : 502).end();
        const data = await response.json();
        res.setHeader('Cache-Control', q ? 'private, max-age=60' : 'public, max-age=60');
        return res.status(200).json(data);
    } catch {
        return res.status(502).end();
    }
}
