import { memo, useCallback, type DragEvent } from 'react';
import { Handle, NodeToolbar, Position, type NodeProps, type NodeTypes } from '@xyflow/react';
import {
  BrainCircuit,
  Boxes,
  Braces,
  CloudUpload,
  Crop,
  Download,
  FileArchive,
  FileText,
  ImagePlus,
  Maximize2,
  Merge,
  MoreHorizontal,
  PenLine,
  Plus,
  Scissors,
  Sparkles,
  StickyNote,
  Upload,
  X,
  Copy,
} from 'lucide-react';
import { useCanvasActions } from './CanvasActionsContext';
import type {
  AiNodeData,
  CanvasNode,
  ExportNodeData,
  GroupNodeData,
  NoteNodeData,
  ScriptSplitNodeData,
  StoryboardGenNodeData,
  StoryboardNodeData,
  UploadNodeData,
} from './types';

const SCRIPT_SPLIT_TEMPLATES: Array<{
  id: ScriptSplitNodeData['template'];
  label: string;
  prompt: string;
}> = [
  {
    id: 'breakdown',
    label: '拆剧本',
    prompt: '分析剧本结构，拆解人物、场景、时间线、关键剧情节点和制作风险，最后用表格输出。',
  },
  {
    id: 'quickRead',
    label: '速读',
    prompt: '分析下剧本，我现在需要承制【31-33】集的制作帮我看下【31】的剧情从前面多少集是连着的，我需要必读的，才能不会出现 BUG 的情况。然后分析下【31-33】集中出现的人物包含对应人物的年龄，场景，大概剧情梗概，和这些场景在哪些集数出现过。最后给我输出成一个表格让我下载。',
  },
  {
    id: 'dialogue',
    label: '拆台词',
    prompt: '按角色拆解台词，标注说话人、场景、情绪、潜台词和连续性风险，输出为可复制表格。',
  },
];

function scriptTemplateLabel(data: ScriptSplitNodeData): string {
  if (data.template === 'custom') {
    return data.customTemplateName || '自定义';
  }
  return SCRIPT_SPLIT_TEMPLATES.find((template) => template.id === data.template)?.label ?? '速读';
}

function canReadScriptFile(file: File): boolean {
  return (
    file.type.startsWith('text/') ||
    /\.(txt|md|markdown|srt|csv|json|log)$/i.test(file.name)
  );
}

function stopPropagation(event: React.SyntheticEvent): void {
  event.stopPropagation();
}

function NodeFrame(props: {
  nodeId: string;
  title: string;
  selected?: boolean;
  icon: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  source?: boolean;
  target?: boolean;
}) {
  return (
    <div className={`node-frame ${props.selected ? 'selected' : ''} ${props.className ?? ''}`}>
      <NodeQuickToolbar nodeId={props.nodeId} isVisible={Boolean(props.selected)} />
      {props.target ? <Handle type="target" position={Position.Left} className="flow-handle" /> : null}
      <div className="node-title">
        <span className="node-icon">{props.icon}</span>
        <strong>{props.title}</strong>
      </div>
      {props.children}
      {props.source ? <Handle type="source" position={Position.Right} className="flow-handle" /> : null}
    </div>
  );
}

function NodeQuickToolbar({ nodeId, isVisible }: { nodeId: string; isVisible: boolean }) {
  const actions = useCanvasActions();

  const stopToolbarEvent = (event: React.SyntheticEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <NodeToolbar isVisible={isVisible} position={Position.Top} offset={8}>
      <div className="node-quick-toolbar nodrag" onPointerDown={stopToolbarEvent} onClick={stopToolbarEvent}>
        <button
          type="button"
          className="danger"
          aria-label="删除节点"
          title="删除节点"
          onClick={(event) => {
            event.stopPropagation();
            actions.deleteNode(nodeId);
          }}
        >
          <X size={14} />
        </button>
        <button
          type="button"
          aria-label="复制节点"
          title="复制节点"
          onClick={(event) => {
            event.stopPropagation();
            actions.duplicateNode(nodeId);
          }}
        >
          <Copy size={14} />
        </button>
        <button type="button" aria-label="占位功能 2" title="占位功能 2">
          <MoreHorizontal size={15} />
        </button>
      </div>
    </NodeToolbar>
  );
}

function ToolButton(props: {
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="icon-button nodrag"
      title={props.label}
      aria-label={props.label}
      disabled={props.disabled}
      onClick={(event) => {
        event.stopPropagation();
        props.onClick();
      }}
    >
      {props.icon}
    </button>
  );
}

function FieldLabel(props: { label: string; children: React.ReactNode }) {
  return (
    <label className="field nodrag" onPointerDown={stopPropagation}>
      <span>{props.label}</span>
      {props.children}
    </label>
  );
}

function UploadNodeComponent({ id, data, selected }: NodeProps<CanvasNode>) {
  const nodeData = data as UploadNodeData;
  const actions = useCanvasActions();

  const processFile = useCallback(
    (file?: File | null) => {
      if (!file || !file.type.startsWith('image/')) {
        return;
      }
      void actions.uploadImage(id, file);
    },
    [actions, id]
  );

  const handleDrop = useCallback(
    (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      event.stopPropagation();
      processFile(event.dataTransfer.files?.[0]);
    },
    [processFile]
  );

  return (
    <NodeFrame
      nodeId={id}
      title={nodeData.title || '上传图片'}
      selected={selected}
      icon={<Upload size={16} />}
      source
      className="upload-node"
    >
      <div className="upload-drop" onDrop={handleDrop} onDragOver={(event) => event.preventDefault()}>
        {nodeData.imageUrl ? (
          <button
            type="button"
            className="image-button nodrag"
            onClick={(event) => {
              event.stopPropagation();
              actions.openImage(nodeData.imageUrl ?? '');
            }}
          >
            <img src={nodeData.imageUrl} alt={nodeData.fileName || '上传图片'} />
          </button>
        ) : (
          <div className="empty-image">
            <ImagePlus size={28} />
            <span>点击或拖入图片</span>
          </div>
        )}
        <input
          className="file-input nodrag"
          type="file"
          accept="image/*"
          onChange={(event) => processFile(event.target.files?.[0])}
          onPointerDown={stopPropagation}
        />
      </div>
      {nodeData.fileName ? <p className="node-meta">{nodeData.fileName}</p> : null}
    </NodeFrame>
  );
}

function AiNodeComponent({ id, data, selected }: NodeProps<CanvasNode>) {
  const nodeData = data as AiNodeData;
  const actions = useCanvasActions();

  return (
    <NodeFrame nodeId={id} title={nodeData.title || 'AI 图片'} selected={selected} icon={<Sparkles size={16} />} source target>
      <FieldLabel label="模型">
        <select
          value={nodeData.model}
          onChange={(event) => actions.updateAiNode(id, { model: event.target.value as AiNodeData['model'] })}
        >
          <option value="nano-banana-2">Nano Banana 2</option>
          <option value="nano-banana-pro">Nano Banana Pro</option>
          <option value="gpt-image-2">GPT Image 2</option>
        </select>
      </FieldLabel>
      <FieldLabel label="尺寸">
        <select
          value={nodeData.size}
          onChange={(event) => actions.updateAiNode(id, { size: event.target.value as AiNodeData['size'] })}
        >
          <option value="1024x1024">1024x1024</option>
          <option value="1024x1536">1024x1536</option>
          <option value="1536x1024">1536x1024</option>
        </select>
      </FieldLabel>
      <FieldLabel label="比例">
        <select
          value={nodeData.aspectRatio}
          onChange={(event) =>
            actions.updateAiNode(id, { aspectRatio: event.target.value as AiNodeData['aspectRatio'] })
          }
        >
          <option value="auto">自动</option>
          <option value="1:1">1:1</option>
          <option value="2:3">2:3</option>
          <option value="3:2">3:2</option>
          <option value="16:9">16:9</option>
          <option value="9:16">9:16</option>
        </select>
      </FieldLabel>
      <textarea
        className="node-textarea nodrag"
        value={nodeData.prompt}
        placeholder="输入提示词，可写 @图1 引用上游图片"
        onChange={(event) => actions.updateAiNode(id, { prompt: event.target.value })}
        onPointerDown={stopPropagation}
      />
      <label className="inline-check nodrag" onPointerDown={stopPropagation}>
        <input
          type="checkbox"
          checked={nodeData.webSearch}
          onChange={(event) => actions.updateAiNode(id, { webSearch: event.target.checked })}
        />
        联网搜索
      </label>
      <button
        type="button"
        className="primary-button nodrag"
        disabled={nodeData.generating}
        onClick={(event) => {
          event.stopPropagation();
          void actions.generateAiImage(id);
        }}
      >
        {nodeData.generating ? '生成中...' : '生成图片'}
      </button>
    </NodeFrame>
  );
}

function ExportNodeComponent({ id, data, selected }: NodeProps<CanvasNode>) {
  const nodeData = data as ExportNodeData;
  const actions = useCanvasActions();
  const hasImage = Boolean(nodeData.imageUrl);

  return (
    <NodeFrame nodeId={id} title={nodeData.title || '导出图片'} selected={selected} icon={<Braces size={16} />} source target>
      <div className="result-preview">
        {nodeData.status === 'generating' ? <div className="generating">生成中</div> : null}
        {nodeData.error ? <div className="error-box">{nodeData.error}</div> : null}
        {nodeData.imageUrl ? (
          <button
            type="button"
            className="image-button nodrag"
            onClick={(event) => {
              event.stopPropagation();
              actions.openImage(nodeData.imageUrl ?? '');
            }}
          >
            <img src={nodeData.imageUrl} alt={nodeData.title} />
          </button>
        ) : (
          <div className="empty-image">等待结果</div>
        )}
      </div>
      {nodeData.prompt ? <p className="node-meta line-clamp">{nodeData.prompt}</p> : null}
      <div className="tool-row">
        <ToolButton label="查看" icon={<Maximize2 size={15} />} disabled={!hasImage} onClick={() => actions.openImage(nodeData.imageUrl ?? '')} />
        <ToolButton label="下载" icon={<Download size={15} />} disabled={!hasImage} onClick={() => actions.downloadImageNode(id)} />
        <ToolButton label="裁剪" icon={<Crop size={15} />} disabled={!hasImage} onClick={() => void actions.cropImageNode(id)} />
        <ToolButton label="标注" icon={<PenLine size={15} />} disabled={!hasImage} onClick={() => void actions.annotateImageNode(id)} />
        <ToolButton label="切割分镜" icon={<Scissors size={15} />} disabled={!hasImage} onClick={() => void actions.splitImageNode(id)} />
      </div>
    </NodeFrame>
  );
}

function NoteNodeComponent({ id, data, selected }: NodeProps<CanvasNode>) {
  const nodeData = data as NoteNodeData;
  const actions = useCanvasActions();
  return (
    <NodeFrame
      nodeId={id}
      title={nodeData.title || '文字标注'}
      selected={selected}
      icon={<StickyNote size={16} />}
      source
      className={`note-node tone-${nodeData.tone}`}
    >
      <textarea
        className="note-input nodrag"
        value={nodeData.text}
        onChange={(event) => actions.updateNodeData(id, { ...nodeData, text: event.target.value })}
        onPointerDown={stopPropagation}
      />
      <div className="swatches nodrag" onPointerDown={stopPropagation}>
        {(['yellow', 'blue', 'green', 'rose'] as const).map((tone) => (
          <button
            key={tone}
            type="button"
            className={`swatch ${tone} ${nodeData.tone === tone ? 'active' : ''}`}
            aria-label={tone}
            onClick={() => actions.updateNodeData(id, { ...nodeData, tone })}
          />
        ))}
      </div>
    </NodeFrame>
  );
}

function ScriptSplitNodeComponent({ id, data, selected }: NodeProps<CanvasNode>) {
  const nodeData = data as ScriptSplitNodeData;
  const actions = useCanvasActions();
  const activeTemplateName = scriptTemplateLabel(nodeData);

  const updateScriptFile = useCallback(
    async (file?: File | null) => {
      if (!file) {
        return;
      }
      const patch: Partial<ScriptSplitNodeData> = {
        fileName: file.name,
        status: 'ready',
      };
      if (canReadScriptFile(file) && file.size <= 900_000) {
        patch.scriptText = await file.text();
      }
      actions.updateNodeData(id, { ...nodeData, ...patch });
    },
    [actions, id, nodeData]
  );

  const handleScriptDrop = useCallback(
    (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      event.stopPropagation();
      void updateScriptFile(event.dataTransfer.files?.[0]);
    },
    [updateScriptFile]
  );

  const addCustomTemplate = useCallback(() => {
    const name = window.prompt('模板名称', '自定义模板');
    if (!name) {
      return;
    }
    const prompt = window.prompt('模板提示词', nodeData.prompt);
    if (!prompt) {
      return;
    }
    actions.updateNodeData(id, {
      ...nodeData,
      template: 'custom',
      customTemplateName: name.trim() || '自定义模板',
      prompt,
      status: 'idle',
    });
  }, [actions, id, nodeData]);

  const runScriptSplit = useCallback(() => {
    actions.updateNodeData(id, {
      ...nodeData,
      status: 'done',
      resultNote: `${activeTemplateName}任务已准备完成，可连接后续节点继续处理。`,
    });
  }, [actions, activeTemplateName, id, nodeData]);

  return (
    <NodeFrame
      nodeId={id}
      title={nodeData.title || '拆剧本'}
      selected={selected}
      icon={<BrainCircuit size={16} />}
      source
      target
      className="script-split-node"
    >
      <div className="script-template-head">
        <FileText size={17} />
        <span>提示词模板</span>
      </div>
      <div className="script-template-row nodrag" onPointerDown={stopPropagation}>
        {SCRIPT_SPLIT_TEMPLATES.map((template) => (
          <button
            key={template.id}
            type="button"
            className={nodeData.template === template.id ? 'active' : ''}
            onClick={() =>
              actions.updateNodeData(id, {
                ...nodeData,
                template: template.id,
                prompt: template.prompt,
                status: 'idle',
              })
            }
          >
            {template.label}
          </button>
        ))}
        {nodeData.template === 'custom' ? (
          <button type="button" className="active custom-template">
            {activeTemplateName}
          </button>
        ) : null}
        <button
          type="button"
          className="script-add-template"
          aria-label="新增模板"
          title="新增模板"
          onClick={addCustomTemplate}
        >
          <Plus size={20} />
        </button>
      </div>
      <textarea
        className="script-prompt-box nodrag"
        value={nodeData.prompt}
        onChange={(event) =>
          actions.updateNodeData(id, {
            ...nodeData,
            prompt: event.target.value,
            status: 'idle',
          })
        }
        onPointerDown={stopPropagation}
      />
      <div className="script-upload-zone nodrag" onDrop={handleScriptDrop} onDragOver={(event) => event.preventDefault()}>
        <CloudUpload size={31} />
        <span>{nodeData.fileName ? nodeData.fileName : '上传剧本文件 / 拖拽文件到这里'}</span>
        <input
          type="file"
          accept=".txt,.md,.markdown,.srt,.csv,.json,.log,.doc,.docx,.pdf"
          onChange={(event) => {
            void updateScriptFile(event.target.files?.[0]);
            event.currentTarget.value = '';
          }}
          onPointerDown={stopPropagation}
        />
      </div>
      {nodeData.scriptText ? (
        <p className="script-file-meta">
          已读取 {nodeData.scriptText.length.toLocaleString()} 字符
        </p>
      ) : null}
      <div className="script-action-row">
        <button
          type="button"
          className="script-mystery-button nodrag"
          aria-label="神秘功能"
          title="神秘功能"
          onClick={(event) => {
            event.stopPropagation();
            actions.updateNodeData(id, { ...nodeData, status: 'ready' });
          }}
        >
          <Sparkles size={30} />
        </button>
        <button
          type="button"
          className="script-run-button nodrag"
          onClick={(event) => {
            event.stopPropagation();
            runScriptSplit();
          }}
        >
          拆
        </button>
      </div>
      {nodeData.resultNote ? <p className="script-result-note">{nodeData.resultNote}</p> : null}
    </NodeFrame>
  );
}

function StoryboardGenNodeComponent({ id, data, selected }: NodeProps<CanvasNode>) {
  const nodeData = data as StoryboardGenNodeData;
  const actions = useCanvasActions();
  const total = nodeData.rows * nodeData.cols;
  const prompts = nodeData.prompts.slice(0, total);
  while (prompts.length < total) {
    prompts.push('');
  }

  return (
    <NodeFrame nodeId={id} title={nodeData.title || '分镜生成'} selected={selected} icon={<Boxes size={16} />} source target>
      <div className="two-cols">
        <FieldLabel label="行">
          <input
            type="number"
            min={1}
            max={9}
            value={nodeData.rows}
            onChange={(event) =>
              actions.resizeStoryboardGrid(id, {
                rows: Number(event.target.value),
                cols: nodeData.cols,
              })
            }
          />
        </FieldLabel>
        <FieldLabel label="列">
          <input
            type="number"
            min={1}
            max={9}
            value={nodeData.cols}
            onChange={(event) =>
              actions.resizeStoryboardGrid(id, {
                rows: nodeData.rows,
                cols: Number(event.target.value),
              })
            }
          />
        </FieldLabel>
      </div>
      <FieldLabel label="单格比例">
        <select
          value={nodeData.cellRatio}
          onChange={(event) =>
            actions.updateNodeData(id, { ...nodeData, cellRatio: event.target.value as StoryboardGenNodeData['cellRatio'] })
          }
        >
          <option value="1:1">1:1</option>
          <option value="16:9">16:9</option>
          <option value="9:16">9:16</option>
          <option value="4:3">4:3</option>
          <option value="3:4">3:4</option>
        </select>
      </FieldLabel>
      <div className="prompt-grid" style={{ gridTemplateColumns: `repeat(${Math.min(nodeData.cols, 3)}, 1fr)` }}>
        {prompts.map((prompt, index) => (
          <textarea
            key={index}
            className="cell-prompt nodrag"
            value={prompt}
            placeholder={`分镜 ${index + 1}`}
            onPointerDown={stopPropagation}
            onChange={(event) => {
              const nextPrompts = prompts.slice();
              nextPrompts[index] = event.target.value;
              actions.updateNodeData(id, { ...nodeData, prompts: nextPrompts });
            }}
          />
        ))}
      </div>
      <div className="checks">
        <label className="inline-check nodrag" onPointerDown={stopPropagation}>
          <input
            type="checkbox"
            checked={nodeData.keepStyle}
            onChange={(event) => actions.updateNodeData(id, { ...nodeData, keepStyle: event.target.checked })}
          />
          风格一致
        </label>
        <label className="inline-check nodrag" onPointerDown={stopPropagation}>
          <input
            type="checkbox"
            checked={nodeData.noText}
            onChange={(event) => actions.updateNodeData(id, { ...nodeData, noText: event.target.checked })}
          />
          禁止文字
        </label>
        <label className="inline-check nodrag" onPointerDown={stopPropagation}>
          <input
            type="checkbox"
            checked={nodeData.autoFill}
            onChange={(event) => actions.updateNodeData(id, { ...nodeData, autoFill: event.target.checked })}
          />
          空格推测
        </label>
      </div>
      <div className="button-row">
        <button
          type="button"
          className="secondary-button nodrag"
          disabled={nodeData.generating}
          onClick={(event) => {
            event.stopPropagation();
            void actions.generateStoryboardImage(id, true);
          }}
        >
          网格预览
        </button>
        <button
          type="button"
          className="primary-button nodrag"
          disabled={nodeData.generating}
          onClick={(event) => {
            event.stopPropagation();
            void actions.generateStoryboardImage(id, false);
          }}
        >
          {nodeData.generating ? '生成中...' : '生成整图'}
        </button>
      </div>
    </NodeFrame>
  );
}

function StoryboardNodeComponent({ id, data, selected }: NodeProps<CanvasNode>) {
  const nodeData = data as StoryboardNodeData;
  const actions = useCanvasActions();

  return (
    <NodeFrame nodeId={id} title={nodeData.title || '分镜切割'} selected={selected} icon={<Scissors size={16} />} source target className="storyboard-node">
      <div className="storyboard-options">
        <label className="inline-check nodrag" onPointerDown={stopPropagation}>
          <input
            type="checkbox"
            checked={nodeData.showIndex}
            onChange={(event) => actions.updateStoryboardNode(id, { showIndex: event.target.checked })}
          />
          序号
        </label>
        <label className="inline-check nodrag" onPointerDown={stopPropagation}>
          <input
            type="checkbox"
            checked={nodeData.showNotes}
            onChange={(event) => actions.updateStoryboardNode(id, { showNotes: event.target.checked })}
          />
          备注
        </label>
      </div>
      <div className="frame-grid" style={{ gridTemplateColumns: `repeat(${Math.min(nodeData.cols, 3)}, 1fr)` }}>
        {nodeData.frames.map((frame, index) => (
          <div className="frame-card nodrag" key={frame.id} onPointerDown={stopPropagation}>
            <button type="button" className="frame-image" onClick={() => actions.openImage(frame.imageUrl)}>
              <img src={frame.imageUrl} alt={`分镜 ${index + 1}`} />
              <span>{index + 1}</span>
            </button>
            <textarea
              value={frame.note}
              placeholder="备注"
              onChange={(event) => actions.updateStoryboardFrame(id, frame.id, { note: event.target.value })}
            />
            <div className="mini-actions">
              <button type="button" onClick={() => actions.moveStoryboardFrame(id, frame.id, -1)}>←</button>
              <button type="button" onClick={() => actions.moveStoryboardFrame(id, frame.id, 1)}>→</button>
              <button type="button" onClick={() => actions.extractStoryboardFrame(id, frame.id)}>编辑</button>
              <button type="button" onClick={() => void actions.replaceStoryboardFrameFromInput(id, frame.id)}>输入替换</button>
            </div>
          </div>
        ))}
      </div>
      <div className="button-row">
        <button
          type="button"
          className="secondary-button nodrag"
          onClick={(event) => {
            event.stopPropagation();
            void actions.downloadStoryboardZip(id);
          }}
        >
          <FileArchive size={15} />
          打包帧
        </button>
        <button
          type="button"
          className="primary-button nodrag"
          onClick={(event) => {
            event.stopPropagation();
            void actions.mergeStoryboard(id);
          }}
        >
          <Merge size={15} />
          合并导出
        </button>
      </div>
    </NodeFrame>
  );
}

function GroupNodeComponent({ id, data, selected }: NodeProps<CanvasNode>) {
  const nodeData = data as GroupNodeData;
  return (
    <div
      className={`group-node ${selected ? 'selected' : ''}`}
      style={{ borderColor: nodeData.color, backgroundColor: `${nodeData.color}18` }}
    >
      <NodeQuickToolbar nodeId={id} isVisible={Boolean(selected)} />
      <div className="group-label" style={{ backgroundColor: nodeData.color }}>
        {nodeData.title || '分组'}
      </div>
    </div>
  );
}

export const nodeTypes: NodeTypes = {
  upload: memo(UploadNodeComponent),
  ai: memo(AiNodeComponent),
  export: memo(ExportNodeComponent),
  note: memo(NoteNodeComponent),
  scriptSplit: memo(ScriptSplitNodeComponent),
  storyboardGen: memo(StoryboardGenNodeComponent),
  storyboard: memo(StoryboardNodeComponent),
  group: memo(GroupNodeComponent),
};
