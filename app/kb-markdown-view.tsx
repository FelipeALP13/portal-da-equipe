"use client";

import { Fragment, useMemo, type ReactNode } from "react";
import ExternalLink from "lucide-react/icons/external-link";
import { parseInline, parseManual, resolveManualLink, type ManualBlock, type ManualInline } from "./manual-markdown";

/** Mostra um texto Markdown simples (títulos, listas, tabelas, citações, código, negrito e links). Nada vira HTML cru:
 *  os elementos são montados a partir dos blocos lidos, e só links http(s) viram link (abrem em outra aba). */
export default function MarkdownView({ source }: { source: string }) {
  const blocks = useMemo(() => parseManual(source.replace(/^---\n[\s\S]*?\n---\n?/, "")), [source]);
  return <div className="kb-markdown">{blocks.map((block, index) => <Block key={index} block={block} />)}</div>;
}

function Inline({ tokens }: { tokens: ManualInline[] }): ReactNode {
  return tokens.map((token, index) => {
    if (token.type === "text") return <Fragment key={index}>{token.text}</Fragment>;
    if (token.type === "code") return <code key={index}>{token.text}</code>;
    if (token.type === "strong") return <strong key={index}><Inline tokens={token.children} /></strong>;
    const target = resolveManualLink(token.href);
    const label = <Inline tokens={token.children} />;
    if (target?.kind !== "external") return <Fragment key={index}>{label}</Fragment>;
    return <a key={index} href={target.url} target="_blank" rel="noopener noreferrer nofollow">{label}<ExternalLink size={12} aria-hidden="true" /></a>;
  });
}

const text = (value: string) => <Inline tokens={parseInline(value)} />;

function Block({ block }: { block: ManualBlock }) {
  if (block.type === "heading") return block.level <= 2 ? <h3>{text(block.text)}</h3> : <h4>{text(block.text)}</h4>;
  if (block.type === "paragraph") return <p>{block.lines.map((line, index) => <Fragment key={index}>{index > 0 && <br />}{text(line)}</Fragment>)}</p>;
  if (block.type === "quote") return <blockquote>{block.lines.map((line, index) => <p key={index}>{text(line)}</p>)}</blockquote>;
  if (block.type === "code") return <pre><code>{block.text}</code></pre>;
  if (block.type === "table") return <div className="help-table"><table>
    <thead><tr>{block.header.map((cell, index) => <th key={index} scope="col">{text(cell)}</th>)}</tr></thead>
    <tbody>{block.rows.map((row, rowIndex) => <tr key={rowIndex}>{row.map((cell, index) => <td key={index}>{text(cell)}</td>)}</tr>)}</tbody>
  </table></div>;
  const items = block.items.map((item, index) => <li key={index}>{text(item.text)}{item.sub.length > 0 && <ul>{item.sub.map((sub, subIndex) => <li key={subIndex}>{text(sub)}</li>)}</ul>}</li>);
  return block.ordered ? <ol start={block.start}>{items}</ol> : <ul>{items}</ul>;
}
