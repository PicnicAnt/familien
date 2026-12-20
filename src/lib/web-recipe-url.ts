import { z } from "zod";

/** A public web page: the server reads it, so never a local or private address. */
export const webRecipeUrl = z.url({ protocol: /^https?$/ }).refine((value) => {
  const host = new URL(value).hostname;
  return host.includes(".") && !/^[\d.]+$/.test(host) && !host.includes(":") && !/(^|\.)(localhost|local|internal)$/.test(host);
});
