const countryNames = new Intl.DisplayNames(["en"], { type: "region" });

export function visitorLocation(headers: Headers | undefined): string | null {
    const read = (name: string) => Buffer.from(headers?.get(name) ?? "", "latin1").toString("utf8");
    const code = headers?.get("cf-ipcountry") ?? "";
    const country = /^[A-Z]{2}$/.test(code) && code !== "XX" ? countryNames.of(code) : undefined;
    const parts = new Set([read("cf-ipcity"), read("cf-region"), country].filter(Boolean));
    return [...parts].join(", ") || null;
}
