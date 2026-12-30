import { t } from '../i18n.js';
import { button, el } from './dom.js';
import { baseName, samePath } from './tabs.js';

/**
 * Render the Files panel: the JSON files of the opened folder as a tree
 * (folders first, then files). Folders start collapsed except the root;
 * the folder holding the active file is expanded so it stays visible.
 * @param {HTMLElement} container
 * @param {(path: string) => void} onSelect called with the file's full path
 * @param {(path: string, event: MouseEvent, kind: 'file'|'dir') => void} [onContextMenu]
 *   a file or folder was right-clicked; the caller shows its menu
 * @param {() => void} [onOpenFolder] offered while no folder is open
 * @param {{ onRemove?: (path: string) => void, onClear?: () => void }} [recentActions]
 *   for the recent files, listed while no folder is open
 */
export function createSidebar(container, onSelect, onContextMenu, onOpenFolder, { onRemove, onClear } = {}) {
  /** @type {{ root: TreeDir, truncated?: boolean } | null} */
  let tree = null;
  let activePath = null;
  /** @type {string[]} */
  let recent = [];
  /** Folder paths currently expanded. */
  const expanded = new Set();

  function render() {
    container.innerHTML = '';
    if (!tree) {
      container.appendChild(message(t('No folder loaded')));
      if (onOpenFolder) container.appendChild(button(t('Open Folder…'), 'vault-btn sidebar__open', onOpenFolder));
      if (recent.length) container.appendChild(renderRecent());
      return;
    }
    const { root } = tree;
    const list = document.createElement('div');
    list.className = 'file-tree';
    list.setAttribute('role', 'tree');
    list.setAttribute('aria-label', root.name);
    list.appendChild(renderDir(root, 0));
    container.appendChild(list);
    if (root.dirs.length === 0 && root.files.length === 0) {
      container.appendChild(message(t('No files to open in this folder')));
    }
    if (tree.truncated) {
      container.appendChild(message(t('Large folder: only part of it is shown')));
    }
  }

  function renderRecent() {
    const section = el('section', 'recent-files');
    section.setAttribute('aria-label', t('Recent files'));
    const head = el('div', 'recent-files__head');
    head.append(el('span', undefined, t('Recent files')), button(t('Clear list'), 'recent-files__clear', () => onClear?.()));
    section.append(head);
    for (const path of recent) {
      const row = el('div', 'sidebar__item recent-files__row');
      const active = activePath !== null && samePath(path, activePath);
      row.classList.toggle('active', active);
      const open = button('', 'recent-files__open', () => onSelect(path));
      open.title = path;
      if (active) open.setAttribute('aria-current', 'true');
      const folder = path.split(/[\\/]/).at(-2) ?? '';
      open.append(el('span', 'recent-files__name', baseName(path)), el('span', 'recent-files__folder', folder));
      const remove = button('×', 'recent-files__remove', () => onRemove?.(path));
      remove.title = t('Remove from the list');
      remove.setAttribute('aria-label', t('Remove {0} from the list', baseName(path)));
      row.append(open, remove);
      section.append(row);
    }
    return section;
  }

  function message(text) {
    const el = document.createElement('div');
    el.className = 'sidebar__item sidebar__item--message';
    el.textContent = text;
    return el;
  }

  /** @param {TreeDir} dir @param {number} depth */
  function renderDir(dir, depth) {
    const group = document.createElement('div');
    const open = expanded.has(dir.path);

    const row = document.createElement('div');
    row.className = 'sidebar__item file-tree__dir';
    row.setAttribute('role', 'treeitem');
    row.setAttribute('aria-expanded', String(open));
    row.style.paddingLeft = indent(depth);
    row.title = dir.path;
    const chevron = document.createElement('span');
    chevron.className = 'file-tree__chevron';
    chevron.textContent = open ? '▾' : '▸';
    const name = document.createElement('span');
    name.className = 'file-tree__name';
    name.textContent = dir.name;
    row.append(chevron, name);
    row.addEventListener('click', () => {
      if (expanded.has(dir.path)) expanded.delete(dir.path);
      else expanded.add(dir.path);
      render();
    });
    if (onContextMenu) {
      row.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        onContextMenu(dir.path, event, 'dir');
      });
    }
    group.appendChild(row);

    if (open) {
      const children = document.createElement('div');
      children.setAttribute('role', 'group');
      for (const child of dir.dirs) children.appendChild(renderDir(child, depth + 1));
      for (const file of dir.files) children.appendChild(renderFile(file, depth + 1));
      group.appendChild(children);
    }
    return group;
  }

  /** @param {TreeFile} file @param {number} depth */
  function renderFile(file, depth) {
    const item = document.createElement('div');
    item.className = 'sidebar__item file-tree__file';
    item.setAttribute('role', 'treeitem');
    if (file.path === activePath) {
      item.classList.add('active');
      item.setAttribute('aria-selected', 'true');
    }
    item.style.paddingLeft = indent(depth);
    item.title = file.path;

    const nameEl = document.createElement('span');
    nameEl.className = 'file-tree__name';
    nameEl.textContent = file.name;
    const metaEl = document.createElement('span');
    metaEl.className = 'file-tree__meta';
    metaEl.textContent = formatSize(file.size);
    item.append(nameEl, metaEl);
    item.addEventListener('click', () => {
      activePath = file.path;
      onSelect(file.path);
      render();
    });
    if (onContextMenu) {
      item.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        onContextMenu(file.path, event, 'file');
      });
    }
    return item;
  }

  function indent(depth) {
    return `calc(var(--space-3) + ${depth * 12}px)`;
  }

  /** Expand every folder on the way to `path`; false when it is not in the tree. */
  function revealPath(dir, path) {
    if (dir.files.some((f) => f.path === path)) {
      expanded.add(dir.path);
      return true;
    }
    for (const child of dir.dirs) {
      if (revealPath(child, path)) {
        expanded.add(dir.path);
        return true;
      }
    }
    return false;
  }

  render();

  return {
    /** Keep `from` expanded under its new path `to` after a folder rename. */
    renameExpanded(from, to) {
      for (const path of [...expanded]) {
        if (path === from || path.startsWith(`${from}\\`) || path.startsWith(`${from}/`)) {
          expanded.delete(path);
          expanded.add(to + path.slice(from.length));
        }
      }
    },
    /** @param {{ root: TreeDir, truncated?: boolean } | null} next */
    setTree(next) {
      // A rescan of the same folder (after a rename, say) keeps what is open.
      if (next?.root.path !== tree?.root.path) expanded.clear();
      tree = next;
      if (tree) {
        expanded.add(tree.root.path);
        if (activePath) revealPath(tree.root, activePath);
      }
      render();
    },
    /** @param {string[]} paths newest first */
    setRecent(paths) {
      recent = paths;
      if (!tree) render();
    },
    /** @param {string | null} path */
    setActive(path) {
      activePath = path;
      if (tree && path) revealPath(tree.root, path);
      render();
    },
  };
}

/** @param {number} size */
export function formatSize(size) {
  return size ? `${Math.max(1, Math.round(size / 1024))} KB` : '';
}

/**
 * @typedef {{ name: string, path: string, size: number, modified: number | null }} TreeFile
 * @typedef {{ name: string, path: string, dirs: TreeDir[], files: TreeFile[] }} TreeDir
 */
