import type { APIRoute } from "astro";
import { examples, type Folder } from "../../../lib/example.ts";

// A cacheable, path-only index. Never include a record's source or ID.
function directoryIndex(root: Folder) {
  const index: Record<string, string[]> = {};
  function visit(folder: Folder, prefix: string) {
    index[prefix] = [
      ...folder.files.map(file => file.name),
      ...folder.folders.map(child => child.name + "/"),
    ];
    for (const child of folder.folders) visit(child, prefix + child.name + "/");
  }
  for (const child of root.folders) visit(child, child.name + "/");
  return index;
}

export function getStaticPaths() {
  return examples.map(({ id, tree }) => ({
    params: { company: id },
    props: { tree },
  }));
}

export const GET: APIRoute<{ tree: Folder }> = ({ props }) =>
  Response.json(directoryIndex(props.tree));
