/**
 * Serialize structured data for a `<script type="application/ld+json">` tag.
 *
 * `JSON.stringify` alone leaves `</script>` intact, so a title or description
 * containing it would close the tag and run as HTML. Escaping `<` keeps the
 * JSON identical for a parser and inert for the browser.
 */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
