// Download files into the browser cache and report real progress, by bytes, for the loading screens.

/**
 * Fetch every file at once and call onProgress with the share downloaded so far (0 to 1), counted
 * in bytes from each file's real size. Until a file's size is known it counts as the average of
 * the sizes seen so far. A file that fails counts as done: a missing sound must never block the shop.
 * @param {string[]} urls
 * @param {(fraction: number) => void} onProgress
 * @returns {Promise<void>}
 */
export function preloadFiles(urls, onProgress) {
    const files = urls.map(() => ({ size: null, loaded: 0, done: false }));
    const report = () => {
        const known = files.filter((f) => f.size);
        const average = known.length ? known.reduce((sum, f) => sum + f.size, 0) / known.length : 1;
        let total = 0;
        let loaded = 0;
        for (const f of files) {
            const size = f.size || average;
            total += size;
            loaded += f.done ? size : Math.min(f.loaded, size);
        }
        onProgress(total ? loaded / total : 1);
    };
    report();
    return Promise.all(
        urls.map(async (url, i) => {
            const f = files[i];
            try {
                const res = await fetch(url);
                f.size = Number(res.headers.get("content-length")) || null;
                if (res.body && f.size) {
                    const reader = res.body.getReader();
                    for (;;) {
                        const { done, value } = await reader.read();
                        if (done) break;
                        f.loaded += value.byteLength;
                        report();
                    }
                } else {
                    f.size = (await res.blob()).size || null;
                }
            } catch {
                // Counted as done below.
            }
            f.done = true;
            report();
        })
    ).then(() => undefined);
}
