import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import {
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  SelectionMode,
  useReactFlow,
  type Connection,
  type EdgeChange,
  type FinalConnectionState,
  type NodeChange,
  type OnConnectStartParams,
  type Viewport,
  type XYPosition,
} from '@xyflow/react';
import JSZip from 'jszip';
import {
  Braces,
  BrainCircuit,
  Boxes,
  Bot,
  Check,
  ChevronLeft,
  ChevronRight,
  CircuitBoard,
  Cpu,
  DatabaseZap,
  Folder,
  FolderOpen,
  Globe2,
  Group,
  ImagePlus,
  Languages,
  ListTree,
  LogOut,
  Menu,
  MessageCircle,
  Moon,
  Plus,
  Redo2,
  RotateCcw,
  ScanSearch,
  Search,
  Settings,
  Sparkles,
  SquarePen,
  Star,
  StickyNote,
  Sun,
  Trash2,
  Undo2,
} from 'lucide-react';
import { CanvasActionsContext, type CanvasActions } from './CanvasActionsContext';
import { CANVAS_EDGE_TYPE, edgeTypes } from './edges';
import { nodeTypes } from './nodes';
import {
  annotateImage,
  callGptCompatibleImageApi,
  createId,
  cropImageToRatio,
  detectAspectRatio,
  downloadBlob,
  downloadUrl,
  fileToDataUrl,
  generateLocalAiImage,
  generateStoryboardImage as renderStoryboardImage,
  mergeStoryboardFrames,
  sourceToBlob,
  splitImage,
} from './imageTools';
import type {
  AiNodeData,
  ApiSettings,
  CanvasEdge,
  CanvasNode,
  CanvasNodeData,
  CanvasNodeType,
  CanvasProject,
  ExportNodeData,
  Snapshot,
  StoryboardFrame,
  StoryboardGenNodeData,
  StoryboardNodeData,
} from './types';

const STORAGE_KEY = 'lycanvas-flow-projects-v1';
const SETTINGS_KEY = 'lycanvas-flow-settings-v1';
const THEME_KEY = 'lycanvas-flow-theme-v1';
const LANGUAGE_KEY = 'lycanvas-flow-language-v1';
const SHARED_PROJECTS_ENDPOINT = '/api/projects';
const DEFAULT_VIEWPORT: Viewport = { x: 0, y: 0, zoom: 1 };
const NODE_WIDTH: Record<CanvasNodeType, number> = {
  upload: 260,
  ai: 320,
  export: 300,
  note: 260,
  scriptSplit: 560,
  storyboardGen: 380,
  storyboard: 520,
  group: 520,
};

const DEFAULT_SETTINGS: ApiSettings = {
  mode: 'local',
  nanoBananaBaseUrl: '',
  nanoBananaApiKey: '',
  gptImageBaseUrl: '',
  gptImageApiKey: '',
  gptImageModel: 'gpt-image-2',
};

type AppTheme = 'dark' | 'light';
type AppLanguage = 'zh' | 'en';

type AppPanel = 'add' | 'assets' | 'templates' | 'favorites' | 'history' | 'user';

const ADD_NODE_MENU: Array<{
  type: CanvasNodeType;
  label: string;
  description: string;
  icon: React.ReactNode;
}> = [
  { type: 'upload', label: '上传图片', description: '导入本地图片素材', icon: <ImagePlus size={16} /> },
  { type: 'ai', label: 'AI 图片', description: '文生图 / 图生图节点', icon: <Sparkles size={16} /> },
  { type: 'scriptSplit', label: '拆剧本', description: '剧本速读、拆解和台词整理', icon: <SquarePen size={16} /> },
  { type: 'storyboardGen', label: '分镜生成', description: '多宫格分镜整图', icon: <Boxes size={16} /> },
  { type: 'storyboard', label: '分镜切割', description: '整理帧、备注和导出', icon: <ListTree size={16} /> },
  { type: 'export', label: '导出图片', description: '承接生成或工具结果', icon: <Braces size={16} /> },
  { type: 'note', label: '文字标注', description: '画布说明和备注', icon: <StickyNote size={16} /> },
  { type: 'group', label: '分组', description: '圈选整理一组节点', icon: <Group size={16} /> },
];

const ASSET_FOLDERS = ['角色', '场景', '道具', '风格', '音效', 'Others'];

const PROMPT_TEMPLATES = [
  {
    title: 'Tech Product Ad',
    prompt: '极简科技产品广告，金属质感，暗色摄影棚，清晰轮廓光，高级商业视觉',
    tone: 'tech',
  },
  {
    title: 'F1 Rapid Tire Swap',
    prompt: '一级方程式赛车维修区高速换胎，运动摄影，雨后地面反光，速度感',
    tone: 'racing',
  },
  {
    title: 'Japanese Eerie Horror',
    prompt: '日式诡异恐怖短片画面，老木屋走廊，低照度，红衣角色，胶片颗粒',
    tone: 'horror',
  },
  {
    title: 'Monster Clash POV',
    prompt: '第一视角怪兽对峙，望远镜遮罩，黄昏烟尘，巨兽压迫感',
    tone: 'monster',
  },
  {
    title: 'Cave Monster Clash',
    prompt: '洞穴中探险者遭遇巨型怪物，体积对比强烈，尘土与逆光，电影分镜',
    tone: 'cave',
  },
  {
    title: '英雄史诗电影赞歌',
    prompt: '英雄史诗电影海报，强烈红蓝对比光，人物半身，厚重服饰，戏剧化构图',
    tone: 'hero',
  },
];

function cloneSnapshot(nodes: CanvasNode[], edges: CanvasEdge[]): Snapshot {
  return {
    nodes: structuredClone(nodes),
    edges: structuredClone(edges),
  };
}

function createNodeData(type: CanvasNodeType): CanvasNodeData {
  if (type === 'upload') {
    return { kind: 'upload', title: '上传图片' };
  }
  if (type === 'ai') {
    return {
      kind: 'ai',
      title: 'AI 图片',
      prompt: '',
      model: 'nano-banana-2',
      size: '1024x1024',
      aspectRatio: 'auto',
      webSearch: false,
    };
  }
  if (type === 'export') {
    return { kind: 'export', title: '导出图片', status: 'idle' };
  }
  if (type === 'note') {
    return { kind: 'note', title: '文字标注', text: '写下备注或制作说明', tone: 'yellow' };
  }
  if (type === 'scriptSplit') {
    return {
      kind: 'scriptSplit',
      title: '拆剧本',
      template: 'quickRead',
      prompt: '分析下剧本，我现在需要承制【31-33】集的制作帮我看下【31】的剧情从前面多少集是连着的，我需要必读的，才能不会出现 BUG 的情况。然后分析下【31-33】集中出现的人物包含对应人物的年龄，场景，大概剧情梗概，和这些场景在哪些集数出现过。最后给我输出成一个表格让我下载。',
      scriptText: '',
      status: 'idle',
    };
  }
  if (type === 'storyboardGen') {
    return {
      kind: 'storyboardGen',
      title: '分镜生成',
      rows: 3,
      cols: 3,
      prompts: Array.from({ length: 9 }, (_, index) => `镜头 ${index + 1}`),
      keepStyle: true,
      noText: true,
      autoFill: true,
      cellRatio: '16:9',
    };
  }
  if (type === 'storyboard') {
    return {
      kind: 'storyboard',
      title: '分镜切割',
      rows: 3,
      cols: 3,
      frames: [],
      showIndex: true,
      showNotes: true,
    };
  }
  return { kind: 'group', title: '分组', color: '#38bdf8' };
}

function createNode(
  type: CanvasNodeType,
  position: XYPosition,
  data?: Partial<CanvasNodeData>
): CanvasNode {
  const baseData = createNodeData(type);
  const width = NODE_WIDTH[type];
  const height =
    type === 'storyboard' ? 520
      : type === 'scriptSplit' ? 560
      : type === 'storyboardGen' ? 560
        : type === 'group' ? 320
          : undefined;
  return {
    id: createId(type),
    type,
    position,
    data: { ...baseData, ...(data ?? {}) } as CanvasNodeData,
    style: {
      width,
      ...(height ? { height } : {}),
    },
    zIndex: type === 'group' ? -1 : undefined,
    selectable: true,
  };
}

function normalizeCanvasEdge(edge: CanvasEdge): CanvasEdge {
  return {
    ...edge,
    type: CANVAS_EDGE_TYPE,
  };
}

function normalizeProjectEdges(project: CanvasProject): CanvasProject {
  return {
    ...project,
    edges: project.edges.map(normalizeCanvasEdge),
  };
}

function createInitialProject(): CanvasProject {
  const now = Date.now();
  const upload = createNode('upload', { x: 60, y: 120 });
  const ai = createNode('ai', { x: 420, y: 90 }, {
    prompt: '基于 @图1 生成电影感概念图，清晰构图，高质量光影',
  } as Partial<CanvasNodeData>);
  const storyboard = createNode('storyboardGen', { x: 820, y: 70 });
  const note = createNode('note', { x: 88, y: 430 }, {
    text: '右键画布添加节点；上传图片后可连到 AI 或分镜节点作为参考。',
  } as Partial<CanvasNodeData>);

  return {
    id: createId('project'),
    name: '老陆画布简化板',
    createdAt: now,
    updatedAt: now,
    nodes: [upload, ai, storyboard, note],
    edges: [
      {
        id: createId('edge'),
        source: upload.id,
        target: ai.id,
        type: CANVAS_EDGE_TYPE,
      },
    ],
    viewport: DEFAULT_VIEWPORT,
  };
}

function normalizeProjectName(name: string): string {
  const normalized = name.trim().replace(/\s+/g, ' ');
  return normalized || '未命名项目';
}

function dedupeProjectsByName(
  projects: CanvasProject[],
  preferredProjectId?: string
): CanvasProject[] {
  const winners = new Map<string, CanvasProject>();
  for (const project of projects) {
    const key = normalizeProjectName(project.name).toLocaleLowerCase();
    const current = winners.get(key);
    if (
      !current ||
      project.id === preferredProjectId ||
      (current.id !== preferredProjectId && project.updatedAt >= current.updatedAt)
    ) {
      winners.set(key, {
        ...project,
        name: normalizeProjectName(project.name),
      });
    }
  }

  return Array.from(winners.values()).sort((a, b) => b.updatedAt - a.updatedAt);
}

function loadProjects(): CanvasProject[] {
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    return [createInitialProject()];
  }
  try {
    const parsed = JSON.parse(raw) as CanvasProject[];
    return parsed.length > 0
      ? dedupeProjectsByName(parsed.map(normalizeProjectEdges))
      : [createInitialProject()];
  } catch {
    return [createInitialProject()];
  }
}

function loadSettings(): ApiSettings {
  const raw = window.localStorage.getItem(SETTINGS_KEY);
  if (!raw) {
    return DEFAULT_SETTINGS;
  }
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) as Partial<ApiSettings> };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function loadTheme(): AppTheme {
  return window.localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
}

function loadLanguage(): AppLanguage {
  return window.localStorage.getItem(LANGUAGE_KEY) === 'en' ? 'en' : 'zh';
}

function getClientPosition(event: MouseEvent | TouchEvent): { x: number; y: number } | null {
  if ('clientX' in event) {
    return { x: event.clientX, y: event.clientY };
  }
  const touch = event.changedTouches[0] ?? event.touches[0];
  return touch ? { x: touch.clientX, y: touch.clientY } : null;
}

function canHaveInput(type: CanvasNodeType): boolean {
  return type === 'ai' || type === 'scriptSplit' || type === 'storyboardGen' || type === 'storyboard' || type === 'export';
}

function canHaveOutput(type: CanvasNodeType): boolean {
  return type !== 'group';
}

function nodeImages(node: CanvasNode | undefined): string[] {
  if (!node) {
    return [];
  }
  const data = node.data;
  if (data.kind === 'upload' && data.imageUrl) {
    return [data.imageUrl];
  }
  if (data.kind === 'export' && data.imageUrl) {
    return [data.imageUrl];
  }
  if (data.kind === 'storyboard') {
    return data.frames.map((frame) => frame.imageUrl).filter(Boolean);
  }
  return [];
}

function createLocalCacheProjects(projects: CanvasProject[]): CanvasProject[] {
  return projects.map((project) => ({
    ...project,
    nodes: project.nodes.map((node) => {
      const data = structuredClone(node.data) as CanvasNodeData;
      if (data.kind === 'upload' || data.kind === 'export') {
        delete (data as { imageUrl?: string }).imageUrl;
      }
      if (data.kind === 'storyboard') {
        data.frames = data.frames.map((frame) => ({ ...frame, imageUrl: '' }));
      }
      return { ...node, data };
    }),
  }));
}

function safeSetLocalStorage(key: string, value: string): boolean {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function saveProjectsToLocalStorage(projects: CanvasProject[]): void {
  if (safeSetLocalStorage(STORAGE_KEY, JSON.stringify(projects))) {
    return;
  }
  safeSetLocalStorage(STORAGE_KEY, JSON.stringify(createLocalCacheProjects(projects)));
}

function projectImageCount(project: CanvasProject): number {
  return project.nodes.reduce((count, node) => count + nodeImages(node).length, 0);
}

function mergeProjectsForSharing(
  localProjects: CanvasProject[],
  sharedProjects: CanvasProject[],
  preferredProjectId?: string
): CanvasProject[] {
  const winners = new Map<string, CanvasProject>();
  for (const project of [...sharedProjects, ...localProjects]) {
    const key = normalizeProjectName(project.name).toLocaleLowerCase();
    const normalizedProject = normalizeProjectEdges({ ...project, name: normalizeProjectName(project.name) });
    const current = winners.get(key);
    if (!current) {
      winners.set(key, normalizedProject);
      continue;
    }

    const projectImages = projectImageCount(normalizedProject);
    const currentImages = projectImageCount(current);
    const projectIsPreferred = normalizedProject.id === preferredProjectId;
    const currentIsPreferred = current.id === preferredProjectId;
    if (
      projectImages > currentImages ||
      (projectImages === currentImages &&
        ((projectIsPreferred && !currentIsPreferred) ||
          (projectIsPreferred === currentIsPreferred && normalizedProject.updatedAt >= current.updatedAt) ||
          (!currentIsPreferred && normalizedProject.updatedAt >= current.updatedAt)))
    ) {
      winners.set(key, normalizedProject);
    }
  }

  return Array.from(winners.values()).sort((a, b) => b.updatedAt - a.updatedAt);
}

function isTypingTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (!element) {
    return false;
  }
  const tag = element.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || element.isContentEditable;
}

function normalizeGrid(rows: number, cols: number): { rows: number; cols: number } {
  return {
    rows: Math.max(1, Math.min(9, Math.floor(rows || 1))),
    cols: Math.max(1, Math.min(9, Math.floor(cols || 1))),
  };
}

function App() {
  const reactFlow = useReactFlow<CanvasNode, CanvasEdge>();
  const [projects, setProjects] = useState<CanvasProject[]>(loadProjects);
  const [currentProjectId, setCurrentProjectId] = useState(() => projects[0]?.id ?? '');
  const activeProject = projects.find((project) => project.id === currentProjectId) ?? projects[0];
  const activeProjectId = activeProject?.id ?? '';
  const [nodes, setNodes] = useState<CanvasNode[]>(activeProject?.nodes ?? []);
  const [edges, setEdges] = useState<CanvasEdge[]>(activeProject?.edges ?? []);
  const [settings, setSettings] = useState<ApiSettings>(loadSettings);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [theme, setTheme] = useState<AppTheme>(loadTheme);
  const [language, setLanguage] = useState<AppLanguage>(loadLanguage);
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const [isProjectNameEditing, setIsProjectNameEditing] = useState(false);
  const [projectNameDraft, setProjectNameDraft] = useState(activeProject?.name ?? '未命名项目');
  const [imageViewerSource, setImageViewerSource] = useState<string | null>(null);
  const [activePanel, setActivePanel] = useState<AppPanel | null>(null);
  const [menu, setMenu] = useState<{
    screen: { x: number; y: number };
    flow: XYPosition;
    connectFrom?: { nodeId: string; handleType: 'source' | 'target' };
  } | null>(null);
  const [pendingConnect, setPendingConnect] = useState<{
    nodeId: string;
    handleType: 'source' | 'target';
  } | null>(null);
  const clipboardRef = useRef<Snapshot | null>(null);
  const historyRef = useRef<{ past: Snapshot[]; future: Snapshot[] }>({ past: [], future: [] });
  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);
  const projectSwitchRef = useRef(false);
  const projectNameInputRef = useRef<HTMLInputElement | null>(null);
  const startupProjectsRef = useRef(projects);
  const startupProjectIdRef = useRef(currentProjectId);
  const [sharedProjectsReady, setSharedProjectsReady] = useState(false);

  const saveActiveProjectNow = useCallback(() => {
    if (!activeProjectId) {
      return;
    }
    const viewport = reactFlow.getViewport();
    const updatedAt = Date.now();
    setProjects((current) =>
      dedupeProjectsByName(
        current.map((project) =>
          project.id === activeProjectId
            ? {
                ...project,
                nodes,
                edges,
                viewport,
                updatedAt,
              }
            : project
        ),
        activeProjectId
      )
    );
  }, [activeProjectId, edges, nodes, reactFlow]);

  const assetImages = useMemo(() => {
    return nodes
      .flatMap((node) => {
        const images = nodeImages(node);
        return images.map((imageUrl, index) => ({
          id: `${node.id}-${index}`,
          title:
            node.data.kind === 'upload'
              ? node.data.fileName || node.data.title
              : node.data.kind === 'export'
                ? node.data.title
                : `分镜 ${index + 1}`,
          imageUrl,
          type: node.data.kind,
        }));
      })
      .slice(0, 24);
  }, [nodes]);

  const historyImages = useMemo(() => {
    return nodes
      .filter((node) => node.data.kind === 'export' && Boolean(node.data.imageUrl))
      .map((node) => ({
        id: node.id,
        title: node.data.kind === 'export' ? node.data.title : '生成图片',
        imageUrl: node.data.kind === 'export' ? node.data.imageUrl ?? '' : '',
        prompt: node.data.kind === 'export' ? node.data.prompt ?? '' : '',
      }))
      .reverse();
  }, [nodes]);

  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  useEffect(() => {
    edgesRef.current = edges;
  }, [edges]);

  useEffect(() => {
    let cancelled = false;
    async function hydrateSharedProjects() {
      try {
        const response = await fetch(SHARED_PROJECTS_ENDPOINT, { cache: 'no-store' });
        if (!response.ok) {
          throw new Error(`共享项目读取失败: ${response.status}`);
        }
        const parsed = await response.json() as unknown;
        const sharedProjects = Array.isArray(parsed) ? parsed as CanvasProject[] : [];
        const merged = mergeProjectsForSharing(startupProjectsRef.current, sharedProjects, startupProjectIdRef.current);
        if (cancelled || merged.length === 0) {
          return;
        }
        setProjects(merged);
        setCurrentProjectId((current) =>
          merged.some((project) => project.id === current) ? current : merged[0]?.id ?? ''
        );
      } catch {
        // The app still works with localStorage when the dev sharing API is unavailable.
      } finally {
        if (!cancelled) {
          setSharedProjectsReady(true);
        }
      }
    }
    void hydrateSharedProjects();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    saveProjectsToLocalStorage(projects);
    if (!sharedProjectsReady) {
      return;
    }

    const controller = new AbortController();
    const snapshot = projects;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const response = await fetch(SHARED_PROJECTS_ENDPOINT, {
            cache: 'no-store',
            signal: controller.signal,
          });
          const parsed = response.ok ? await response.json() as unknown : [];
          const sharedProjects = Array.isArray(parsed) ? parsed as CanvasProject[] : [];
          const merged = mergeProjectsForSharing(snapshot, sharedProjects, currentProjectId);
          await fetch(SHARED_PROJECTS_ENDPOINT, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(merged),
            signal: controller.signal,
          });
        } catch {
          // Local persistence remains available if sharing fails.
        }
      })();
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [currentProjectId, projects, sharedProjectsReady]);

  useEffect(() => {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    window.localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  useEffect(() => {
    window.localStorage.setItem(LANGUAGE_KEY, language);
    document.documentElement.lang = language === 'zh' ? 'zh-CN' : 'en';
  }, [language]);

  useEffect(() => {
    if (!isProjectNameEditing) {
      setProjectNameDraft(activeProject?.name ?? '未命名项目');
    }
  }, [activeProject?.name, isProjectNameEditing]);

  useEffect(() => {
    if (!isProjectNameEditing) {
      return;
    }
    projectNameInputRef.current?.focus();
    projectNameInputRef.current?.select();
  }, [isProjectNameEditing]);

  useEffect(() => {
    if (!activeProject) {
      return;
    }
    projectSwitchRef.current = true;
    setNodes(activeProject.nodes);
    setEdges(activeProject.edges.map(normalizeCanvasEdge));
    historyRef.current = { past: [], future: [] };
    requestAnimationFrame(() => {
      if (window.innerWidth < 700) {
        reactFlow.fitView({ duration: 140, padding: 0.18 });
      } else {
        reactFlow.setViewport(activeProject.viewport ?? DEFAULT_VIEWPORT, { duration: 140 });
      }
      projectSwitchRef.current = false;
    });
  }, [activeProject?.id, reactFlow]);

  useEffect(() => {
    let resizeTimer: number | null = null;
    const handleResize = () => {
      if (window.innerWidth >= 700) {
        return;
      }
      if (resizeTimer) {
        window.clearTimeout(resizeTimer);
      }
      resizeTimer = window.setTimeout(() => {
        reactFlow.fitView({ duration: 160, padding: 0.18 });
      }, 120);
    };
    window.addEventListener('resize', handleResize);
    return () => {
      if (resizeTimer) {
        window.clearTimeout(resizeTimer);
      }
      window.removeEventListener('resize', handleResize);
    };
  }, [reactFlow]);

  useEffect(() => {
    if (!activeProjectId || projectSwitchRef.current) {
      return;
    }
    const timer = window.setTimeout(() => {
      saveActiveProjectNow();
    }, 220);
    return () => window.clearTimeout(timer);
  }, [activeProjectId, edges, nodes, saveActiveProjectNow]);

  const pushHistory = useCallback(() => {
    historyRef.current = {
      past: [...historyRef.current.past.slice(-39), cloneSnapshot(nodesRef.current, edgesRef.current)],
      future: [],
    };
  }, []);

  const restoreSnapshot = useCallback((snapshot: Snapshot) => {
    setNodes(structuredClone(snapshot.nodes));
    setEdges(structuredClone(snapshot.edges));
  }, []);

  const undo = useCallback(() => {
    const past = historyRef.current.past;
    const previous = past[past.length - 1];
    if (!previous) {
      return;
    }
    historyRef.current = {
      past: past.slice(0, -1),
      future: [cloneSnapshot(nodesRef.current, edgesRef.current), ...historyRef.current.future],
    };
    restoreSnapshot(previous);
  }, [restoreSnapshot]);

  const redo = useCallback(() => {
    const next = historyRef.current.future[0];
    if (!next) {
      return;
    }
    historyRef.current = {
      past: [...historyRef.current.past, cloneSnapshot(nodesRef.current, edgesRef.current)],
      future: historyRef.current.future.slice(1),
    };
    restoreSnapshot(next);
  }, [restoreSnapshot]);

  const updateNodeData = useCallback((nodeId: string, patch: Partial<CanvasNodeData>) => {
    setNodes((current) =>
      current.map((node) =>
        node.id === nodeId
          ? { ...node, data: { ...node.data, ...patch } as CanvasNodeData }
          : node
      )
    );
  }, []);

  const addCanvasNode = useCallback(
    (
      type: CanvasNodeType,
      position: XYPosition,
      options?: {
        data?: Partial<CanvasNodeData>;
        connectFrom?: { nodeId: string; handleType: 'source' | 'target' };
      }
    ): string => {
      pushHistory();
      const node = createNode(type, position, options?.data);
      setNodes((current) => [...current, node]);
      if (options?.connectFrom) {
        const connection = options.connectFrom;
        if (connection.handleType === 'source' && canHaveInput(type)) {
          setEdges((current) =>
            addEdge({ id: createId('edge'), source: connection.nodeId, target: node.id, type: CANVAS_EDGE_TYPE }, current)
          );
        }
        if (connection.handleType === 'target' && canHaveOutput(type)) {
          setEdges((current) =>
            addEdge({ id: createId('edge'), source: node.id, target: connection.nodeId, type: CANVAS_EDGE_TYPE }, current)
          );
        }
      }
      return node.id;
    },
    [pushHistory]
  );

  const addResultNode = useCallback(
    (sourceId: string, data: Partial<ExportNodeData>, yOffset = 0): string => {
      const source = nodesRef.current.find((node) => node.id === sourceId);
      const position = source
        ? { x: source.position.x + (Number(source.style?.width) || 320) + 120, y: source.position.y + yOffset }
        : reactFlow.screenToFlowPosition({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
      const resultId = addCanvasNode('export', position, {
        data: {
          kind: 'export',
          title: data.title ?? '导出图片',
          status: data.status ?? 'done',
          ...data,
        } as Partial<CanvasNodeData>,
      });
      setEdges((current) =>
        addEdge({ id: createId('edge'), source: sourceId, target: resultId, type: CANVAS_EDGE_TYPE }, current)
      );
      return resultId;
    },
    [addCanvasNode, reactFlow]
  );

  const collectInputImages = useCallback((nodeId: string): string[] => {
    const sourceIds = edgesRef.current
      .filter((edge) => edge.target === nodeId)
      .map((edge) => edge.source);
    return sourceIds.flatMap((sourceId) =>
      nodeImages(nodesRef.current.find((node) => node.id === sourceId))
    );
  }, []);

  const getPrimaryNodeImage = useCallback((nodeId: string): string | null => {
    const node = nodesRef.current.find((item) => item.id === nodeId);
    return nodeImages(node)[0] ?? null;
  }, []);

  const uploadImage = useCallback(
    async (nodeId: string, file: File) => {
      pushHistory();
      const imageUrl = await fileToDataUrl(file);
      let aspectRatio = '1:1';
      try {
        aspectRatio = await detectAspectRatio(imageUrl);
      } catch {
        aspectRatio = '1:1';
      }
      updateNodeData(nodeId, {
        imageUrl,
        fileName: file.name,
        title: file.name || '上传图片',
        aspectRatio,
      } as Partial<CanvasNodeData>);
    },
    [pushHistory, updateNodeData]
  );

  const generateAiImage = useCallback(
    async (nodeId: string) => {
      const node = nodesRef.current.find((item) => item.id === nodeId);
      if (!node || node.data.kind !== 'ai') {
        return;
      }
      pushHistory();
      updateNodeData(nodeId, { generating: true } as Partial<CanvasNodeData>);
      const resultId = addResultNode(nodeId, {
        title: '生成结果',
        status: 'generating',
        prompt: node.data.prompt,
      }, 24);
      const references = collectInputImages(nodeId);
      try {
        await new Promise((resolve) => window.setTimeout(resolve, 380));
        const imageUrl =
          settings.mode === 'gpt-compatible' && node.data.model === 'gpt-image-2'
            ? await callGptCompatibleImageApi({
                settings,
                prompt: node.data.prompt,
                size: node.data.size,
                references,
              })
            : await generateLocalAiImage({
                prompt: node.data.prompt,
                model: node.data.model,
                size: node.data.size,
                references,
                aspectRatio: node.data.aspectRatio,
              });
        updateNodeData(resultId, {
          imageUrl,
          status: 'done',
          title: '生成结果',
          prompt: node.data.prompt,
        } as Partial<CanvasNodeData>);
      } catch (error) {
        updateNodeData(resultId, {
          status: 'error',
          error: error instanceof Error ? error.message : String(error),
        } as Partial<CanvasNodeData>);
      } finally {
        updateNodeData(nodeId, { generating: false } as Partial<CanvasNodeData>);
      }
    },
    [addResultNode, collectInputImages, pushHistory, settings, updateNodeData]
  );

  const generateStoryboard = useCallback(
    async (nodeId: string, gridOnly = false) => {
      const node = nodesRef.current.find((item) => item.id === nodeId);
      if (!node || node.data.kind !== 'storyboardGen') {
        return;
      }
      pushHistory();
      updateNodeData(nodeId, { generating: true } as Partial<CanvasNodeData>);
      const data = node.data;
      const { rows, cols } = normalizeGrid(data.rows, data.cols);
      const total = rows * cols;
      const prompts = data.prompts.slice(0, total);
      while (prompts.length < total) prompts.push('');
      try {
        await new Promise((resolve) => window.setTimeout(resolve, 260));
        const imageUrl = await renderStoryboardImage({
          rows,
          cols,
          prompts,
          references: collectInputImages(nodeId),
          keepStyle: data.keepStyle,
          noText: data.noText,
          autoFill: data.autoFill,
          cellRatio: data.cellRatio,
        });
        const resultId = addResultNode(nodeId, {
          title: gridOnly ? '网格预览' : '分镜整图',
          status: 'done',
          imageUrl,
          prompt: `分镜 ${rows}x${cols}`,
          storyboardMeta: {
            rows,
            cols,
            notes: prompts,
          },
        }, 24);
        if (!gridOnly) {
          const frames = await splitImage(imageUrl, rows, cols);
          frames.forEach((frame, index) => {
            frame.note = prompts[index] ?? '';
          });
          const storyboardNode = createNode('storyboard', {
            x: (node.position.x + 520),
            y: node.position.y + 420,
          }, {
            kind: 'storyboard',
            title: '分镜切割',
            rows,
            cols,
            frames,
            showIndex: true,
            showNotes: true,
          } as Partial<CanvasNodeData>);
          setNodes((current) => [...current, storyboardNode]);
          setEdges((current) =>
            addEdge(
              { id: createId('edge'), source: resultId, target: storyboardNode.id, type: CANVAS_EDGE_TYPE },
              current
            )
          );
        }
      } finally {
        updateNodeData(nodeId, { generating: false } as Partial<CanvasNodeData>);
      }
    },
    [addResultNode, collectInputImages, pushHistory, updateNodeData]
  );

  const splitImageNode = useCallback(
    async (nodeId: string) => {
      const source = getPrimaryNodeImage(nodeId);
      if (!source) {
        return;
      }
      const node = nodesRef.current.find((item) => item.id === nodeId);
      const meta = node?.data.kind === 'export' ? node.data.storyboardMeta : undefined;
      const raw = meta ? `${meta.rows},${meta.cols}` : window.prompt('输入行列，例如 3,3', '3,3');
      if (!raw) {
        return;
      }
      const [rowsText, colsText] = raw.split(/[,，xX*]/);
      const { rows, cols } = normalizeGrid(Number(rowsText), Number(colsText));
      pushHistory();
      const frames = await splitImage(source, rows, cols);
      frames.forEach((frame, index) => {
        frame.note = meta?.notes[index] ?? '';
      });
      const sourceNode = nodesRef.current.find((item) => item.id === nodeId);
      const storyboard = createNode('storyboard', {
        x: (sourceNode?.position.x ?? 0) + 420,
        y: (sourceNode?.position.y ?? 0) + 80,
      }, {
        kind: 'storyboard',
        title: '分镜切割',
        rows,
        cols,
        frames,
        showIndex: true,
        showNotes: true,
      } as Partial<CanvasNodeData>);
      setNodes((current) => [...current, storyboard]);
      setEdges((current) =>
        addEdge({ id: createId('edge'), source: nodeId, target: storyboard.id, type: CANVAS_EDGE_TYPE }, current)
      );
    },
    [getPrimaryNodeImage, pushHistory]
  );

  const cropImageNode = useCallback(
    async (nodeId: string) => {
      const source = getPrimaryNodeImage(nodeId);
      if (!source) return;
      const ratio = window.prompt('裁剪比例', '1:1') || '1:1';
      pushHistory();
      const imageUrl = await cropImageToRatio(source, ratio);
      addResultNode(nodeId, { title: `裁剪 ${ratio}`, imageUrl, status: 'done' }, 32);
    },
    [addResultNode, getPrimaryNodeImage, pushHistory]
  );

  const annotateImageNode = useCallback(
    async (nodeId: string) => {
      const source = getPrimaryNodeImage(nodeId);
      if (!source) return;
      const text = window.prompt('输入标注文字', '重点画面') ?? '';
      pushHistory();
      const imageUrl = await annotateImage(source, text);
      addResultNode(nodeId, { title: '标注结果', imageUrl, status: 'done', prompt: text }, 32);
    },
    [addResultNode, getPrimaryNodeImage, pushHistory]
  );

  const downloadImageNode = useCallback((nodeId: string) => {
    const source = getPrimaryNodeImage(nodeId);
    if (source) {
      downloadUrl(source, `${nodeId}.png`);
    }
  }, [getPrimaryNodeImage]);

  const updateStoryboardFrame = useCallback(
    (nodeId: string, frameId: string, patch: Partial<StoryboardFrame>) => {
      setNodes((current) =>
        current.map((node) => {
          if (node.id !== nodeId || node.data.kind !== 'storyboard') {
            return node;
          }
          return {
            ...node,
            data: {
              ...node.data,
              frames: node.data.frames.map((frame) =>
                frame.id === frameId ? { ...frame, ...patch } : frame
              ),
            },
          };
        })
      );
    },
    []
  );

  const moveStoryboardFrame = useCallback((nodeId: string, frameId: string, direction: -1 | 1) => {
    pushHistory();
    setNodes((current) =>
      current.map((node) => {
        if (node.id !== nodeId || node.data.kind !== 'storyboard') {
          return node;
        }
        const frames = node.data.frames.slice();
        const index = frames.findIndex((frame) => frame.id === frameId);
        const nextIndex = index + direction;
        if (index < 0 || nextIndex < 0 || nextIndex >= frames.length) {
          return node;
        }
        [frames[index], frames[nextIndex]] = [frames[nextIndex], frames[index]];
        return { ...node, data: { ...node.data, frames } };
      })
    );
  }, [pushHistory]);

  const extractStoryboardFrame = useCallback(
    (nodeId: string, frameId: string) => {
      const node = nodesRef.current.find((item) => item.id === nodeId);
      if (!node || node.data.kind !== 'storyboard') return;
      const frame = node.data.frames.find((item) => item.id === frameId);
      if (!frame) return;
      pushHistory();
      addResultNode(nodeId, {
        title: '单帧编辑',
        imageUrl: frame.imageUrl,
        status: 'done',
        prompt: frame.note,
      }, 24);
    },
    [addResultNode, pushHistory]
  );

  const replaceStoryboardFrameFromInput = useCallback(
    async (nodeId: string, frameId: string) => {
      const replacement = collectInputImages(nodeId)[0];
      if (!replacement) {
        window.alert('请先把图片节点连到这个分镜节点');
        return;
      }
      pushHistory();
      updateStoryboardFrame(nodeId, frameId, { imageUrl: replacement });
    },
    [collectInputImages, pushHistory, updateStoryboardFrame]
  );

  const mergeStoryboard = useCallback(
    async (nodeId: string) => {
      const node = nodesRef.current.find((item) => item.id === nodeId);
      if (!node || node.data.kind !== 'storyboard') {
        return;
      }
      pushHistory();
      const imageUrl = await mergeStoryboardFrames({
        frames: node.data.frames,
        rows: node.data.rows,
        cols: node.data.cols,
        showIndex: node.data.showIndex,
        showNotes: node.data.showNotes,
      });
      addResultNode(nodeId, {
        title: '分镜合并导出',
        imageUrl,
        status: 'done',
        storyboardMeta: {
          rows: node.data.rows,
          cols: node.data.cols,
          notes: node.data.frames.map((frame) => frame.note),
        },
      }, 24);
    },
    [addResultNode, pushHistory]
  );

  const downloadStoryboardZip = useCallback(async (nodeId: string) => {
    const node = nodesRef.current.find((item) => item.id === nodeId);
    if (!node || node.data.kind !== 'storyboard') {
      return;
    }
    const zip = new JSZip();
    for (let index = 0; index < node.data.frames.length; index += 1) {
      const frame = node.data.frames[index];
      zip.file(`frame-${String(index + 1).padStart(2, '0')}.png`, await sourceToBlob(frame.imageUrl));
      zip.file(`frame-${String(index + 1).padStart(2, '0')}.txt`, frame.note || '');
    }
    const blob = await zip.generateAsync({ type: 'blob' });
    downloadBlob(blob, `${node.data.title || 'storyboard'}-frames.zip`);
  }, []);

  const resizeStoryboardGrid = useCallback((nodeId: string, patch: Pick<StoryboardGenNodeData, 'rows' | 'cols'>) => {
    const { rows, cols } = normalizeGrid(patch.rows, patch.cols);
    setNodes((current) =>
      current.map((node) => {
        if (node.id !== nodeId || node.data.kind !== 'storyboardGen') {
          return node;
        }
        const total = rows * cols;
        const prompts = node.data.prompts.slice(0, total);
        while (prompts.length < total) prompts.push('');
        return { ...node, data: { ...node.data, rows, cols, prompts } };
      })
    );
  }, []);

  const updateAiNode = useCallback((nodeId: string, patch: Partial<AiNodeData>) => {
    updateNodeData(nodeId, patch as Partial<CanvasNodeData>);
  }, [updateNodeData]);

  const updateStoryboardNode = useCallback((nodeId: string, patch: Partial<StoryboardNodeData>) => {
    updateNodeData(nodeId, patch as Partial<CanvasNodeData>);
  }, [updateNodeData]);

  const deleteNode = useCallback((nodeId: string) => {
    pushHistory();
    setNodes((current) => current.filter((node) => node.id !== nodeId));
    setEdges((current) => current.filter((edge) => edge.source !== nodeId && edge.target !== nodeId));
  }, [pushHistory]);

  const deleteEdge = useCallback((edgeId: string) => {
    pushHistory();
    setEdges((current) => current.filter((edge) => edge.id !== edgeId));
  }, [pushHistory]);

  const duplicateNode = useCallback((nodeId: string) => {
    const source = nodesRef.current.find((node) => node.id === nodeId);
    if (!source) {
      return;
    }
    pushHistory();
    const duplicate: CanvasNode = {
      ...structuredClone(source),
      id: createId(source.type),
      selected: true,
      position: {
        x: source.position.x + 42,
        y: source.position.y + 42,
      },
    };
    setNodes((current): CanvasNode[] => {
      const clearedNodes: CanvasNode[] = current.map((node) => ({ ...node, selected: false }));
      return [...clearedNodes, duplicate];
    });
    setEdges((current) => current.map((edge) => ({ ...edge, selected: false })));
  }, [pushHistory]);

  const actions = useMemo<CanvasActions>(() => ({
    deleteNode,
    deleteEdge,
    duplicateNode,
    updateNodeData,
    uploadImage,
    generateAiImage,
    generateStoryboardImage: generateStoryboard,
    splitImageNode,
    cropImageNode,
    annotateImageNode,
    downloadImageNode,
    openImage: setImageViewerSource,
    mergeStoryboard,
    downloadStoryboardZip,
    updateStoryboardFrame,
    moveStoryboardFrame,
    extractStoryboardFrame,
    replaceStoryboardFrameFromInput,
    resizeStoryboardGrid,
    updateAiNode,
    updateStoryboardNode,
  }), [
    annotateImageNode,
    cropImageNode,
    deleteEdge,
    deleteNode,
    duplicateNode,
    downloadImageNode,
    downloadStoryboardZip,
    extractStoryboardFrame,
    generateAiImage,
    generateStoryboard,
    mergeStoryboard,
    moveStoryboardFrame,
    replaceStoryboardFrameFromInput,
    resizeStoryboardGrid,
    splitImageNode,
    updateAiNode,
    updateNodeData,
    updateStoryboardFrame,
    updateStoryboardNode,
    uploadImage,
  ]);

  const onNodesChange = useCallback((changes: NodeChange<CanvasNode>[]) => {
    if (changes.some((change) => change.type === 'remove')) {
      pushHistory();
    }
    setNodes((current) => applyNodeChanges(changes, current));
  }, [pushHistory]);

  const onEdgesChange = useCallback((changes: EdgeChange<CanvasEdge>[]) => {
    if (changes.some((change) => change.type === 'remove')) {
      pushHistory();
    }
    setEdges((current) => applyEdgeChanges(changes, current));
  }, [pushHistory]);

  const onConnect = useCallback((connection: Connection) => {
    if (!connection.source || !connection.target || connection.source === connection.target) {
      return;
    }
    const source = nodesRef.current.find((node) => node.id === connection.source);
    const target = nodesRef.current.find((node) => node.id === connection.target);
    if (!source || !target || !canHaveOutput(source.type) || !canHaveInput(target.type)) {
      return;
    }
    pushHistory();
    setEdges((current) =>
      addEdge({ ...connection, id: createId('edge'), type: CANVAS_EDGE_TYPE }, current)
    );
  }, [pushHistory]);

  const deleteSelection = useCallback(() => {
    const selectedNodeIds = nodesRef.current.filter((node) => node.selected).map((node) => node.id);
    const selectedEdgeIds = edgesRef.current.filter((edge) => edge.selected).map((edge) => edge.id);
    if (selectedNodeIds.length === 0 && selectedEdgeIds.length === 0) {
      return;
    }
    pushHistory();
    setNodes((current) => current.filter((node) => !selectedNodeIds.includes(node.id)));
    setEdges((current) =>
      current.filter(
        (edge) =>
          !selectedEdgeIds.includes(edge.id) &&
          !selectedNodeIds.includes(edge.source) &&
          !selectedNodeIds.includes(edge.target)
      )
    );
  }, [pushHistory]);

  const copySelection = useCallback(() => {
    const selectedNodes = nodesRef.current.filter((node) => node.selected && node.type !== 'group');
    if (selectedNodes.length === 0) {
      return;
    }
    const selectedIds = new Set(selectedNodes.map((node) => node.id));
    clipboardRef.current = {
      nodes: structuredClone(selectedNodes),
      edges: structuredClone(
        edgesRef.current.filter((edge) => selectedIds.has(edge.source) && selectedIds.has(edge.target))
      ),
    };
  }, []);

  const pasteSelection = useCallback(() => {
    const snapshot = clipboardRef.current;
    if (!snapshot) {
      return;
    }
    pushHistory();
    const idMap = new Map<string, string>();
    const pastedNodes = snapshot.nodes.map((node) => {
      const nextId = createId(node.type);
      idMap.set(node.id, nextId);
      return {
        ...structuredClone(node),
        id: nextId,
        selected: true,
        position: {
          x: node.position.x + 42,
          y: node.position.y + 42,
        },
      };
    });
    const pastedEdges = snapshot.edges
      .map((edge) => {
        const source = idMap.get(edge.source);
        const target = idMap.get(edge.target);
        if (!source || !target) {
          return null;
        }
        return {
          ...structuredClone(edge),
          id: createId('edge'),
          source,
          target,
        };
      })
      .filter((edge): edge is CanvasEdge => Boolean(edge));
    setNodes((current) => {
      const clearedNodes: CanvasNode[] = current.map((node) => ({ ...node, selected: false }));
      return clearedNodes.concat(pastedNodes);
    });
    setEdges((current) => {
      const clearedEdges: CanvasEdge[] = current.map((edge) => ({ ...edge, selected: false }));
      return clearedEdges.concat(pastedEdges);
    });
  }, [pushHistory]);

  const groupSelection = useCallback(() => {
    const selected = nodesRef.current.filter((node) => node.selected && node.type !== 'group');
    if (selected.length < 2) {
      return;
    }
    const minX = Math.min(...selected.map((node) => node.position.x));
    const minY = Math.min(...selected.map((node) => node.position.y));
    const maxX = Math.max(...selected.map((node) => node.position.x + (Number(node.style?.width) || 260)));
    const maxY = Math.max(...selected.map((node) => node.position.y + (Number(node.style?.height) || 260)));
    addCanvasNode('group', { x: minX - 42, y: minY - 58 }, {
      data: {
        kind: 'group',
        title: '分组',
        color: '#38bdf8',
      } as Partial<CanvasNodeData>,
    });
    setNodes((current) =>
      current.map((node) =>
        node.type === 'group' && node.selected
          ? {
              ...node,
              style: {
                ...node.style,
                width: maxX - minX + 84,
                height: maxY - minY + 116,
              },
              selected: false,
            }
          : node
      )
    );
  }, [addCanvasNode]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target)) {
        return;
      }
      const mod = event.metaKey || event.ctrlKey;
      if ((event.key === 'Delete' || event.key === 'Backspace') && !mod) {
        event.preventDefault();
        deleteSelection();
      }
      if (mod && event.key.toLowerCase() === 'c') {
        event.preventDefault();
        copySelection();
      }
      if (mod && event.key.toLowerCase() === 'v') {
        event.preventDefault();
        pasteSelection();
      }
      if (mod && event.key.toLowerCase() === 'z' && !event.shiftKey) {
        event.preventDefault();
        undo();
      }
      if ((mod && event.key.toLowerCase() === 'z' && event.shiftKey) || (mod && event.key.toLowerCase() === 'y')) {
        event.preventDefault();
        redo();
      }
      if (mod && event.key.toLowerCase() === 'g') {
        event.preventDefault();
        groupSelection();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [copySelection, deleteSelection, groupSelection, pasteSelection, redo, undo]);

  useEffect(() => {
    const handlePaste = async (event: ClipboardEvent) => {
      const selectedUpload = nodesRef.current.find((node) => node.selected && node.data.kind === 'upload');
      if (!selectedUpload) {
        return;
      }
      const imageItem = Array.from(event.clipboardData?.items ?? []).find((item) => item.type.startsWith('image/'));
      const file = imageItem?.getAsFile();
      if (!file) {
        return;
      }
      event.preventDefault();
      await uploadImage(selectedUpload.id, file);
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [uploadImage]);

  const handlePaneContextMenu = useCallback((event: ReactMouseEvent<Element> | MouseEvent) => {
    event.preventDefault();
    const flow = reactFlow.screenToFlowPosition({ x: event.clientX, y: event.clientY });
    setMenu({ screen: { x: event.clientX, y: event.clientY }, flow });
  }, [reactFlow]);

  const handleConnectStart = useCallback((_event: MouseEvent | TouchEvent, params: OnConnectStartParams) => {
    if (!params.nodeId || !params.handleType) {
      return;
    }
    setPendingConnect({ nodeId: params.nodeId, handleType: params.handleType });
  }, []);

  const handleConnectEnd = useCallback((event: MouseEvent | TouchEvent, state: FinalConnectionState) => {
    const client = getClientPosition(event);
    if (!client || !pendingConnect || state.isValid) {
      setPendingConnect(null);
      return;
    }
    setMenu({
      screen: client,
      flow: reactFlow.screenToFlowPosition(client),
      connectFrom: pendingConnect,
    });
    setPendingConnect(null);
  }, [pendingConnect, reactFlow]);

  const loadProject = useCallback((projectId: string) => {
    if (projectId === activeProjectId) {
      setProjectMenuOpen(false);
      return;
    }
    saveActiveProjectNow();
    setCurrentProjectId(projectId);
    setProjectMenuOpen(false);
    setIsProjectNameEditing(false);
  }, [activeProjectId, saveActiveProjectNow]);

  const startEditingProjectName = useCallback(() => {
    setProjectMenuOpen(false);
    setProjectNameDraft(activeProject?.name ?? '未命名项目');
    setIsProjectNameEditing(true);
  }, [activeProject?.name]);

  const saveProjectName = useCallback(() => {
    if (!activeProjectId) {
      return;
    }
    const name = normalizeProjectName(projectNameDraft);
    const viewport = reactFlow.getViewport();
    const updatedAt = Date.now();
    setProjects((current) =>
      dedupeProjectsByName(
        current.map((project) =>
          project.id === activeProjectId
            ? {
                ...project,
                name,
                nodes,
                edges,
                viewport,
                updatedAt,
              }
            : project
        ),
        activeProjectId
      )
    );
    setCurrentProjectId(activeProjectId);
    setProjectNameDraft(name);
    setIsProjectNameEditing(false);
  }, [activeProjectId, edges, nodes, projectNameDraft, reactFlow]);

  const deleteProject = useCallback((projectId: string) => {
    if (projects.length <= 1) {
      window.alert('至少保留一个项目');
      return;
    }
    if (!window.confirm('删除这个项目？')) {
      return;
    }
    const remainingProjects = projects.filter((project) => project.id !== projectId);
    setProjects(remainingProjects);
    if (currentProjectId === projectId) {
      const next = remainingProjects[0];
      setCurrentProjectId(next?.id ?? '');
      setIsProjectNameEditing(false);
    }
    setProjectMenuOpen(false);
  }, [currentProjectId, projects]);

  const addNodeAtCenter = useCallback((type: CanvasNodeType) => {
    const position = reactFlow.screenToFlowPosition({
      x: window.innerWidth / 2,
      y: window.innerHeight / 2,
    });
    addCanvasNode(type, position);
  }, [addCanvasNode, reactFlow]);

  const closeCanvasOverlays = useCallback(() => {
    setMenu(null);
    setProjectMenuOpen(false);
    setActivePanel(null);
  }, []);

  const handleCanvasAreaClickCapture = useCallback((event: ReactMouseEvent<HTMLElement>) => {
    const target = event.target as HTMLElement | null;
    if (!target) {
      return;
    }
    if (
      target.closest(
        '.topbar, .context-menu, .react-flow__node, .react-flow__edge, .react-flow__controls, .react-flow__minimap, .react-flow__attribution'
      )
    ) {
      return;
    }
    if (target.closest('.react-flow')) {
      closeCanvasOverlays();
    }
  }, [closeCanvasOverlays]);

  return (
    <CanvasActionsContext.Provider value={actions}>
      <div className={`app-shell ${theme === 'light' ? 'light-theme' : ''}`}>
        <main className="canvas-area" onClickCapture={handleCanvasAreaClickCapture}>
          <header className="topbar">
            <button
              type="button"
              className={`project-menu-trigger ${projectMenuOpen ? 'active' : ''}`}
              aria-label="画布项目"
              aria-expanded={projectMenuOpen}
              onClick={() => {
                setProjectMenuOpen((current) => !current);
                setIsProjectNameEditing(false);
              }}
            >
              <Menu size={18} />
            </button>
            <span className="project-bar-divider" />
            <div className="project-name-shell">
              {isProjectNameEditing ? (
                <>
                  <input
                    ref={projectNameInputRef}
                    className="project-name-input"
                    value={projectNameDraft}
                    onChange={(event) => setProjectNameDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        saveProjectName();
                      }
                      if (event.key === 'Escape') {
                        setProjectNameDraft(activeProject?.name ?? '未命名项目');
                        setIsProjectNameEditing(false);
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="project-name-confirm"
                    aria-label="保存项目名称"
                    onClick={saveProjectName}
                  >
                    <Check size={16} />
                  </button>
                </>
              ) : (
                <button type="button" className="project-name-button" onClick={startEditingProjectName}>
                  {activeProject?.name ?? '未命名项目'}
                </button>
              )}
            </div>
            {projectMenuOpen ? (
              <div className="project-menu-popover">
                <div className="project-menu-list">
                  {projects.map((project) => (
                    <div
                      key={project.id}
                      className={`project-menu-row ${project.id === activeProjectId ? 'active' : ''}`}
                    >
                      <span title={project.name}>{project.name}</span>
                      <button
                        type="button"
                        className="project-row-action"
                        aria-label={`载入 ${project.name}`}
                        onClick={() => loadProject(project.id)}
                      >
                        <FolderOpen size={15} />
                      </button>
                      <button
                        type="button"
                        className="project-row-action danger"
                        aria-label={`删除 ${project.name}`}
                        onClick={() => deleteProject(project.id)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </header>

          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onConnectStart={handleConnectStart}
            onConnectEnd={handleConnectEnd}
            onPaneContextMenu={handlePaneContextMenu}
            onPaneClick={closeCanvasOverlays}
            onMoveEnd={() => {
              if (!projectSwitchRef.current) {
                saveActiveProjectNow();
              }
            }}
            onNodeDragStart={pushHistory}
            deleteKeyCode={null}
            selectionMode={SelectionMode.Partial}
            fitView
            minZoom={0.2}
            maxZoom={2.4}
          >
            <Background variant={BackgroundVariant.Dots} gap={22} size={1.4} />
            <Controls />
            <MiniMap
              pannable
              zoomable
              nodeColor={theme === 'light' ? '#f2f3ed' : undefined}
              nodeStrokeColor={theme === 'light' ? '#1d2322' : undefined}
              nodeStrokeWidth={theme === 'light' ? 5 : 3}
              maskColor={theme === 'light' ? 'rgba(173, 183, 183, 0.42)' : undefined}
            />
          </ReactFlow>

          {menu ? (
            <div className="context-menu" style={{ left: menu.screen.x, top: menu.screen.y }}>
              {ADD_NODE_MENU.map((item) => (
                <button
                  type="button"
                  key={item.type}
                  onClick={() => {
                    addCanvasNode(item.type, menu.flow, { connectFrom: menu.connectFrom });
                    setMenu(null);
                  }}
                >
                  {item.icon}
                  <span>{menu.connectFrom ? `创建并连接 ${item.label}` : item.label}</span>
                </button>
              ))}
            </div>
          ) : null}
        </main>

        <nav className="floating-menu" aria-label="画布菜单">
          <button
            type="button"
            className={`menu-pill menu-plus ${activePanel === 'add' ? 'active' : ''}`}
            aria-label="添加节点"
            title="添加节点"
            onClick={() => setActivePanel((current) => current === 'add' ? null : 'add')}
          >
            <Cpu size={32} />
          </button>
          <button
            type="button"
            className={`menu-icon ${activePanel === 'assets' ? 'active' : ''}`}
            aria-label="素材库"
            title="素材库"
            onClick={() => setActivePanel((current) => current === 'assets' ? null : 'assets')}
          >
            <DatabaseZap size={29} />
          </button>
          <button
            type="button"
            className={`menu-icon ${activePanel === 'templates' ? 'active' : ''}`}
            aria-label="提示词模板库"
            title="提示词模板库"
            onClick={() => setActivePanel((current) => current === 'templates' ? null : 'templates')}
          >
            <BrainCircuit size={29} />
          </button>
          <button
            type="button"
            className={`menu-icon ${activePanel === 'favorites' ? 'active' : ''}`}
            aria-label="收藏"
            title="收藏"
            onClick={() => setActivePanel((current) => current === 'favorites' ? null : 'favorites')}
          >
            <CircuitBoard size={28} />
          </button>
          <button
            type="button"
            className={`menu-icon ${activePanel === 'history' ? 'active' : ''}`}
            aria-label="历史记录"
            title="历史记录"
            onClick={() => setActivePanel((current) => current === 'history' ? null : 'history')}
          >
            <ScanSearch size={30} />
          </button>
          <div className="menu-divider" />
          <button
            type="button"
            className={`menu-avatar ${activePanel === 'user' ? 'active' : ''}`}
            aria-label="用户"
            title="用户"
            onClick={() => setActivePanel((current) => current === 'user' ? null : 'user')}
          >
            <img src="/ly/avatar.png" alt="用户头像" />
          </button>
        </nav>

        {activePanel === 'add' ? (
          <section className="dock-panel add-panel">
            <div className="panel-head">
              <button type="button" aria-label="关闭" onClick={() => setActivePanel(null)}>
                <ChevronLeft size={24} />
              </button>
              <strong>添加节点</strong>
            </div>
            <div className="add-node-grid">
              {ADD_NODE_MENU.map((item) => (
                <button
                  type="button"
                  key={item.type}
                  onClick={() => {
                    addNodeAtCenter(item.type);
                    setActivePanel(null);
                  }}
                >
                  <span className="add-node-icon">{item.icon}</span>
                  <span>
                    <strong>{item.label}</strong>
                    <small>{item.description}</small>
                  </span>
                </button>
              ))}
            </div>
          </section>
        ) : null}

        {activePanel === 'assets' ? (
          <section className="dock-panel library-panel asset-panel">
            <div className="library-head">
              <button type="button" aria-label="返回" onClick={() => setActivePanel(null)}>
                <ChevronLeft size={28} />
              </button>
              <h2>素材库</h2>
              <button type="button" className="ai-role">
                <Bot size={20} />
                AI 角色
              </button>
              <button type="button" className="square-action" aria-label="添加素材" onClick={() => addNodeAtCenter('upload')}>
                <Plus size={28} />
              </button>
            </div>
            <div className="segment-tabs">
              <button type="button" className="active">个人</button>
              <button type="button">团队</button>
            </div>
            <label className="panel-search">
              <Search size={24} />
              <input placeholder="搜索" />
            </label>
            <div className="asset-favorite">
              <Star size={28} />
              <strong>收藏</strong>
            </div>
            <div className="panel-line" />
            <h3 className="section-label">文件夹</h3>
            <div className="folder-list">
              {ASSET_FOLDERS.map((folder) => (
                <button type="button" key={folder}>
                  <ChevronRight size={24} />
                  <Folder size={38} />
                  <span>{folder}</span>
                </button>
              ))}
            </div>
            {assetImages.length > 0 ? (
              <div className="asset-strip">
                {assetImages.slice(0, 6).map((asset) => (
                  <button type="button" key={asset.id} onClick={() => setImageViewerSource(asset.imageUrl)}>
                    <img src={asset.imageUrl} alt={asset.title} />
                    <span>{asset.title}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </section>
        ) : null}

        {activePanel === 'templates' ? (
          <section className="dock-panel template-panel">
            <div className="template-tabs">
              <button type="button" className="active">公共模板</button>
              <button type="button">我的模板</button>
              <button type="button" className="panel-expand" aria-label="展开">
                <Plus size={24} />
              </button>
            </div>
            <label className="panel-search template-search">
              <Search size={24} />
              <input placeholder="搜索资产包..." />
            </label>
            <div className="template-grid">
              {PROMPT_TEMPLATES.map((template) => (
                <button
                  type="button"
                  key={template.title}
                  className="template-card"
                  onClick={() => {
                    addCanvasNode('ai', reactFlow.screenToFlowPosition({ x: 520, y: 240 }), {
                      data: {
                        kind: 'ai',
                        title: template.title,
                        prompt: template.prompt,
                        model: 'nano-banana-2',
                        size: '1024x1024',
                        aspectRatio: 'auto',
                        webSearch: false,
                      } as Partial<CanvasNodeData>,
                    });
                    setActivePanel(null);
                  }}
                >
                  <span className={`template-preview ${template.tone}`} />
                  <strong>{template.title}</strong>
                </button>
              ))}
            </div>
          </section>
        ) : null}

        {activePanel === 'favorites' ? (
          <section className="dock-panel favorite-panel">
            <div className="panel-head">
              <button type="button" aria-label="关闭" onClick={() => setActivePanel(null)}>
                <ChevronLeft size={24} />
              </button>
              <strong>收藏</strong>
            </div>
            <div className="favorite-list">
              {PROMPT_TEMPLATES.slice(0, 3).map((template) => (
                <button type="button" key={template.title}>
                  <Star size={20} />
                  <span>{template.title}</span>
                </button>
              ))}
            </div>
          </section>
        ) : null}

        {activePanel === 'history' ? (
          <section className="dock-panel history-panel">
            <div className="panel-head">
              <button type="button" aria-label="关闭" onClick={() => setActivePanel(null)}>
                <ChevronLeft size={24} />
              </button>
              <strong>历史记录</strong>
            </div>
            <div className="history-grid">
              {historyImages.length > 0 ? historyImages.map((item) => (
                <button type="button" key={item.id} onClick={() => setImageViewerSource(item.imageUrl)}>
                  <img src={item.imageUrl} alt={item.title} />
                  <span>{item.title}</span>
                </button>
              )) : (
                <div className="empty-panel-state">暂无生成图片</div>
              )}
            </div>
          </section>
        ) : null}

        {activePanel === 'user' ? (
          <section className="dock-panel user-panel">
            <div className="user-head">
              <img src="/ly/avatar.png" alt="用户头像" />
              <div>
                <strong>ly11</strong>
                <span>ly11@duck.com</span>
              </div>
            </div>
            <div className="user-panel-footer">
              <button
                type="button"
                aria-label={language === 'zh' ? 'API 设置' : 'API settings'}
                title={language === 'zh' ? 'API 设置' : 'API settings'}
                onClick={() => setSettingsOpen(true)}
              >
                <Settings size={22} />
              </button>
              <button
                type="button"
                aria-label={
                  language === 'zh'
                    ? theme === 'light' ? '切换暗色主题' : '切换亮色主题'
                    : theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'
                }
                title={
                  language === 'zh'
                    ? theme === 'light' ? '切换暗色主题' : '切换亮色主题'
                    : theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'
                }
                onClick={() => setTheme((current) => current === 'light' ? 'dark' : 'light')}
              >
                {theme === 'light' ? <Moon size={22} /> : <Sun size={22} />}
              </button>
              <button
                type="button"
                className="language-toggle"
                aria-label={language === 'zh' ? 'Switch to English' : '切换到中文'}
                title={language === 'zh' ? 'Switch to English' : '切换到中文'}
                onClick={() => setLanguage((current) => current === 'zh' ? 'en' : 'zh')}
              >
                <Globe2 size={22} />
              </button>
              <button
                type="button"
                className="logout-button"
                aria-label={language === 'zh' ? '退出账户' : 'Log out'}
                title={language === 'zh' ? '退出账户' : 'Log out'}
                onClick={() => setActivePanel(null)}
              >
                <LogOut size={22} />
              </button>
            </div>
          </section>
        ) : null}

        {settingsOpen ? (
          <div className="modal-backdrop" onMouseDown={() => setSettingsOpen(false)}>
            <div className="settings-modal" onMouseDown={(event) => event.stopPropagation()}>
              <div className="modal-title">
                <strong>API 端口设置</strong>
                <button type="button" onClick={() => setSettingsOpen(false)}>关闭</button>
              </div>
              <label className="settings-field">
                <span>生成模式</span>
                <select
                  value={settings.mode}
                  onChange={(event) => setSettings({ ...settings, mode: event.target.value as ApiSettings['mode'] })}
                >
                  <option value="local">本地模拟生成</option>
                  <option value="gpt-compatible">GPT Image 2 / New API</option>
                </select>
              </label>
              <div className="settings-card">
                <h3>Nano Banana</h3>
                <input
                  placeholder="Base URL"
                  value={settings.nanoBananaBaseUrl}
                  onChange={(event) => setSettings({ ...settings, nanoBananaBaseUrl: event.target.value })}
                />
                <input
                  placeholder="API Key"
                  type="password"
                  value={settings.nanoBananaApiKey}
                  onChange={(event) => setSettings({ ...settings, nanoBananaApiKey: event.target.value })}
                />
              </div>
              <div className="settings-card">
                <h3>GPT Image 2</h3>
                <input
                  placeholder="https://api.openai.com"
                  value={settings.gptImageBaseUrl}
                  onChange={(event) => setSettings({ ...settings, gptImageBaseUrl: event.target.value })}
                />
                <input
                  placeholder="API Key"
                  type="password"
                  value={settings.gptImageApiKey}
                  onChange={(event) => setSettings({ ...settings, gptImageApiKey: event.target.value })}
                />
                <input
                  placeholder="gpt-image-2"
                  value={settings.gptImageModel}
                  onChange={(event) => setSettings({ ...settings, gptImageModel: event.target.value })}
                />
              </div>
            </div>
          </div>
        ) : null}

        {imageViewerSource ? (
          <div className="image-viewer" onMouseDown={() => setImageViewerSource(null)}>
            <img src={imageViewerSource} alt="查看图片" />
          </div>
        ) : null}

        <button
          type="button"
          className="reset-button"
          title="重置视口"
          onClick={() => reactFlow.fitView({ duration: 220, padding: 0.18 })}
        >
          <RotateCcw size={17} />
        </button>
      </div>
    </CanvasActionsContext.Provider>
  );
}

export default App;
