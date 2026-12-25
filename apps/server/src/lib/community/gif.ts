import { lookup } from "node:dns/promises";
import type { IncomingMessage } from "node:http";
import { get } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { Readable } from "node:stream";
import { HTTPException } from "hono/http-exception";

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_PAGE_BYTES = 512 * 1024;
const MAX_HOPS = 5;

const internal = new BlockList();
for (const range of [
    "0.0.0.0/8",
    "10.0.0.0/8",
    "100.64.0.0/10",
    "127.0.0.0/8",
    "169.254.0.0/16",
    "172.16.0.0/12",
    "192.0.0.0/24",
    "192.0.2.0/24",
    "192.88.99.0/24",
    "192.168.0.0/16",
    "198.18.0.0/15",
    "198.51.100.0/24",
    "203.0.113.0/24",
    "224.0.0.0/4",
    "240.0.0.0/4",
]) {
    const [network, prefix] = range.split("/");
    internal.addSubnet(network!, Number(prefix));
}
export const isInternal = (address: string) => internal.check(address);

/** Bare IPs skip `publicLookup`, so they're refused. */
export function gifSource(input: string, from?: URL): URL | null {
    if (!URL.canParse(input, from)) return null;
    const url = new URL(input, from);
    if (url.protocol !== "https:" || url.port || url.username || url.password) return null;
    return isIP(url.hostname) || url.hostname.startsWith("[") ? null : url;
}

const unavailable = () => new HTTPException(404, { message: "GIF unavailable." });

/** Checked while connecting, so DNS can't change its answer in between. */
const publicLookup: LookupFunction = (hostname, options, callback) => {
    lookup(hostname, { family: 4, all: true }).then(
        (found) => {
            if (!found.length || found.some((a) => isInternal(a.address))) callback(new Error("Not a public address"), "", 4);
            else if (options.all) callback(null, found);
            else callback(null, found[0]!.address, 4);
        },
        (error) => callback(error, "", 4),
    );
};

function request(url: URL, signal: AbortSignal) {
    return new Promise<IncomingMessage>((resolve, reject) => {
        const headers = { "User-Agent": "Mozilla/5.0", Accept: "image/gif,image/webp,*/*;q=0.5", "Accept-Encoding": "identity" };
        const outgoing = get(url, { agent: false, lookup: publicLookup, signal, timeout: 10_000, headers }, resolve);
        outgoing.on("timeout", () => outgoing.destroy(new Error("Timed out")));
        outgoing.on("error", reject);
    });
}

export function gifType(start: Buffer) {
    if (/^GIF8[79]a/.test(start.toString("latin1", 0, 6))) return "image/gif";
    return start.toString("latin1", 0, 4) === "RIFF" && start.toString("latin1", 8, 12) === "WEBP" ? "image/webp" : null;
}

export function previewImage(html: string) {
    for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
        if (!/\b(?:property|name)=["']og:image["']/i.test(tag)) continue;
        const content = /\bcontent=["']([^"']+)["']/i.exec(tag)?.[1];
        if (content) return content.replaceAll("&amp;", "&");
    }
    return null;
}

async function* capped(first: Buffer, rest: AsyncIterable<Buffer>) {
    let size = first.length;
    yield first;
    for await (const chunk of rest) {
        size += chunk.length;
        if (size > MAX_BYTES) throw new Error("GIF too large");
        yield chunk;
    }
}

async function readStart(chunks: AsyncIterator<Buffer>, wanted: number) {
    let start = Buffer.alloc(0);
    while (start.length < wanted) {
        const { value, done } = await chunks.next();
        if (done) break;
        start = Buffer.concat([start, value]);
    }
    return start;
}

/** Fetched here so members' IPs never reach the GIF's host. */
export async function fetchGif(source: URL) {
    const signal = AbortSignal.timeout(60_000);
    let url: URL | null = source;
    let viaPage = false;
    for (let hop = 0; url && hop < MAX_HOPS; hop++) {
        const response = await request(url, signal).catch(() => {
            throw unavailable();
        });
        const { statusCode = 0, headers } = response;
        if (statusCode >= 300 && statusCode < 400 && headers.location) {
            response.destroy();
            url = gifSource(headers.location, url);
            continue;
        }
        const isPage = headers["content-type"]?.startsWith("text/html");
        if (statusCode !== 200 || Number(headers["content-length"] ?? 0) > MAX_BYTES || (isPage && viaPage)) {
            response.destroy();
            break;
        }
        const chunks = response[Symbol.asyncIterator]() as AsyncIterableIterator<Buffer>;
        const start = await readStart(chunks, isPage ? MAX_PAGE_BYTES : 12).catch(() => {
            throw unavailable();
        });
        if (isPage) {
            response.destroy();
            const image = previewImage(start.toString("utf8"));
            url = image ? gifSource(image, url) : null;
            viaPage = true;
            continue;
        }
        const type = gifType(start);
        if (!type) {
            response.destroy();
            break;
        }
        return { type, body: Readable.toWeb(Readable.from(capped(start, chunks))) as ReadableStream<Uint8Array> };
    }
    throw unavailable();
}
