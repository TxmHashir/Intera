/**
 * SkeletonToolbar — bottom control bar for the skeleton (spec §1/§2/§4/§5/§6):
 * joint-movement buttons + Play all, focus buttons (Head/Chest/Arm/Leg), the
 * Pull-apart slider, Labels toggle, the Find-the-bone quiz, and Reset.
 *
 * §3: joint buttons are disabled while the model is pulled apart (slider > 0),
 * since the two clips must never run together.
 *
 * Author: Muhammad Hashir Javed
 */
const JOINTS = [
  { id: 'elbow', label: 'Elbow' },
  { id: 'shoulder', label: 'Shoulder' },
  { id: 'knee', label: 'Knee' },
  { id: 'hip', label: 'Hip' },
  { id: 'neck', label: 'Neck' },
  { id: 'jaw', label: 'Jaw' },
]

const FOCUS = [
  { id: 'head', label: 'Head' },
  { id: 'chest', label: 'Chest' },
  { id: 'arm', label: 'Arm' },
  { id: 'leg', label: 'Leg' },
]

export default function SkeletonToolbar({ controls, actions, activeJoint }) {
  const { labelsOn, explodeT } = controls
  const jointsLocked = explodeT > 0

  return (
    <div className="har-toolbar skl-toolbar">
      {/* Joint movements */}
      <div className="skl-row">
        <span className="skl-row__label">Joints</span>
        <div className="skl-chips">
          {JOINTS.map((j) => (
            <button
              key={j.id}
              type="button"
              className={`skl-chip${activeJoint === j.id ? ' is-on' : ''}`}
              disabled={jointsLocked}
              onClick={() => actions.playJoint(j.id)}
            >
              {j.label}
            </button>
          ))}
          <button
            type="button"
            className={`skl-chip skl-chip--accent${activeJoint === 'all' ? ' is-on' : ''}`}
            disabled={jointsLocked}
            onClick={actions.playAllJoints}
          >
            Play all
          </button>
        </div>
      </div>

      {/* Focus framing */}
      <div className="skl-row">
        <span className="skl-row__label">Focus</span>
        <div className="skl-chips">
          {FOCUS.map((f) => (
            <button key={f.id} type="button" className="skl-chip" onClick={() => actions.focus(f.id)}>
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Pull apart */}
      <div className="har-sliders">
        <label className="har-slider">
          <span>Pull apart</span>
          <input
            type="range"
            min="0"
            max="1"
            step="0.01"
            value={explodeT}
            onChange={(ev) => actions.changeExplode(Number(ev.target.value))}
          />
        </label>
      </div>

      {/* Bottom tools */}
      <div className="har-tools">
        <button
          type="button"
          className={`har-tool${labelsOn ? ' is-on' : ''}`}
          onClick={actions.toggleLabels}
          aria-pressed={labelsOn}
        >
          <span className="har-tool__icon" aria-hidden="true">🏷️</span>
          <span className="har-tool__label">Labels</span>
        </button>
        <button type="button" className="har-tool" onClick={actions.startQuiz}>
          <span className="har-tool__icon" aria-hidden="true">🎯</span>
          <span className="har-tool__label">Find the bone</span>
        </button>
        <button type="button" className="har-tool har-tool--reset" onClick={actions.resetAll}>
          <span className="har-tool__icon" aria-hidden="true">↺</span>
          <span className="har-tool__label">Reset</span>
        </button>
      </div>
    </div>
  )
}
