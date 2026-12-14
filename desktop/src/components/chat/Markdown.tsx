import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { openExternal } from "../../lib/utils";

const components: Components = {
  a: ({ href, children }) => (
    <a
      href={href}
      onClick={(event) => {
        event.preventDefault();
        if (href) void openExternal(href);
      }}
    >
      {children}
    </a>
  ),
  img: ({ src, alt }) => (
    <img className="markdown-image" src={src} alt={alt ?? "Imagen"} loading="lazy" />
  ),
  table: ({ children }) => (
    <div className="markdown-table-wrap">
      <table>{children}</table>
    </div>
  ),
};

export function Markdown({ content }: { content: string }) {
  if (!content.trim()) return null;
  return (
    <div className="markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={components}
        skipHtml
        urlTransform={(url) =>
          /^(https?:|mailto:)/i.test(url) || url.startsWith("/") ? url : ""
        }
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
