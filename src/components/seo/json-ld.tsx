/**
 * Renders a JSON-LD script tag. `<` is escaped to prevent XSS when
 * product names/reviews contain HTML-like text.
 */
export function JsonLd({ data }: { data: unknown }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(data).replace(/</g, "\\u003c"),
      }}
    />
  );
}
