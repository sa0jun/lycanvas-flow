import { memo, type CSSProperties } from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  useStore,
  type EdgeProps,
  type EdgeTypes,
} from '@xyflow/react';
import { X } from 'lucide-react';
import { useCanvasActions } from './CanvasActionsContext';

export const CANVAS_EDGE_TYPE = 'canvasCurve';

function CanvasCurveEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  selected,
  markerEnd,
}: EdgeProps) {
  const actions = useCanvasActions();
  const zoom = useStore((store) => store.transform[2]);
  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    curvature: 0.42,
  });

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={markerEnd}
        interactionWidth={28}
        className={`canvas-edge-path ${selected ? 'selected' : ''}`}
      />
      {selected ? (
        <EdgeLabelRenderer>
          <button
            type="button"
            className="edge-delete-button nodrag nopan"
            aria-label="删除关联"
            title="删除关联"
            style={{
              '--edge-label-x': `${labelX}px`,
              '--edge-label-y': `${labelY}px`,
              '--edge-label-scale': `${1 / zoom}`,
            } as CSSProperties}
            onClick={(event) => {
              event.stopPropagation();
              actions.deleteEdge(id);
            }}
          >
            <X size={13} />
          </button>
        </EdgeLabelRenderer>
      ) : null}
    </>
  );
}

export const edgeTypes: EdgeTypes = {
  [CANVAS_EDGE_TYPE]: memo(CanvasCurveEdge),
};
