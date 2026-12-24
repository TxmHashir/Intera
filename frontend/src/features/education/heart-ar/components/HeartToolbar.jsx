/**
 * HeartToolbar — bottom control bar (spec §8): Beat, Blood flow, Labels, Pull
 * apart, Cut open, Keep on screen, Reset — large touch targets, contextual
 * sliders above the button row. "Keep on screen" only appears in AR mode.
 *
 * Author: Muhammad Hashir Javed
 */
function Toggle({ label, icon, on, onClick }) {
  return (
    <button type="button" className={`har-tool${on ? ' is-on' : ''}`} onClick={onClick} aria-pressed={on}>
      <span className="har-tool__icon" aria-hidden="true">{icon}</span>
      <span className="har-tool__label">{label}</span>
    </button>
  )
}

export default function HeartToolbar({ controls, actions, mode }) {
  const { beatOn, flowOn, flowSpeed, labelsOn, explodeT, cutOn, cutT, kept } = controls
  return (
    <div className="har-toolbar">
      <div className="har-sliders">
        <label className="har-slider">
          <span>Pull apart</span>
          <input type="range" min="0" max="1" step="0.01" value={explodeT}
            onChange={(ev) => actions.changeExplode(Number(ev.target.value))} />
        </label>
        {flowOn && (
          <label className="har-slider">
            <span>Flow speed</span>
            <input type="range" min="0.25" max="2" step="0.05" value={flowSpeed}
              onChange={(ev) => actions.changeFlowSpeed(Number(ev.target.value))} />
          </label>
        )}
        {cutOn && (
          <label className="har-slider">
            <span>Cut depth</span>
            <input type="range" min="0" max="1" step="0.01" value={cutT}
              onChange={(ev) => actions.changeCutPos(Number(ev.target.value))} />
          </label>
        )}
      </div>

      <div className="har-tools">
        <Toggle label="Beat" icon="💓" on={beatOn} onClick={actions.toggleBeat} />
        <Toggle label="Blood flow" icon="🩸" on={flowOn} onClick={actions.toggleFlow} />
        <Toggle label="Labels" icon="🏷️" on={labelsOn} onClick={actions.toggleLabels} />
        <Toggle label="Cut open" icon="✂️" on={cutOn} onClick={actions.toggleCut} />
        {mode === 'ar' && (
          <Toggle label="Keep on screen" icon="📌" on={kept} onClick={actions.toggleKept} />
        )}
        <button type="button" className="har-tool har-tool--reset" onClick={actions.resetAll}>
          <span className="har-tool__icon" aria-hidden="true">↺</span>
          <span className="har-tool__label">Reset</span>
        </button>
      </div>
    </div>
  )
}
