import { useCallback, useEffect, useState } from 'react'
import Camera from './Camera'
import { EXERCISES, findExercise, kindOf, verdictOf, type Rep } from './exercises'
import Summary, { type SaveState } from './Summary'
import Auth from './Auth'
import History from './History'
import { api, type SavedSession, type SessionSummary, type User } from './api'
import Logo from './Logo'
import Gauge from './Gauge'
import { Plate } from './Plate'
import Research from './Research'
import { DEFAULT_MODEL, POSE_MODELS, modelInfo } from './pose'

type Screen = 'start' | 'session' | 'summary' | 'auth' | 'history' | 'saved' | 'research'

// a new key, so everyone starts on the new default model (MoveNet Thunder) once
const MODEL_KEY = 'formcheck-model-v2'

function savedModel() {
  try {
    const id = localStorage.getItem(MODEL_KEY)
    return POSE_MODELS.some((m) => m.id === id) ? id! : DEFAULT_MODEL
  } catch {
    return DEFAULT_MODEL
  }
}

function App() {
  const [screen, setScreen] = useState<Screen>('start')
  const [file, setFile] = useState<File | null>(null)
  const [reps, setReps] = useState<Rep[]>([])
  const [exerciseId, setExerciseId] = useState(EXERCISES[0].id)
  const [user, setUser] = useState<User | null>(null)
  const [saveState, setSaveState] = useState<SaveState>('guest')
  const [previous, setPrevious] = useState<SessionSummary | undefined>()
  const [saved, setSaved] = useState<SavedSession | null>(null)
  const [modelId, setModelId] = useState(savedModel)

  function pickModel(id: string) {
    setModelId(id)
    try {
      localStorage.setItem(MODEL_KEY, id)
    } catch {
      // not saved between visits, still used now
    }
  }

  const exercise = EXERCISES.find((x) => x.id === exerciseId) ?? EXERCISES[0]
  const clipName = file?.name ?? 'Live camera'
  const addRep = useCallback((rep: Rep) => setReps((old) => [...old, rep]), [])

  // stay signed in between visits: the API remembers the user with a cookie
  useEffect(() => {
    api.me().then(setUser).catch(() => setUser(null))
  }, [])

  function begin(video: File | null) {
    setReps([])
    setFile(video)
    setScreen('session')
  }

  // save the set to the user's history, then find their previous one to compare with
  async function finish() {
    setPrevious(undefined)
    setScreen('summary')
    if (!user || reps.length === 0) {
      setSaveState('guest')
      return
    }
    setSaveState('saving')
    try {
      const { id } = await api.saveSession(exercise.id, clipName, reps)
      setSaveState('saved')
      const list = await api.sessions(exercise.id)
      setPrevious(list.find((s) => s.id !== id))
    } catch {
      setSaveState('error')
    }
  }

  async function openSaved(summary: SessionSummary, before: SessionSummary | undefined) {
    const session = await api.session(summary.id)
    setSaved(session)
    setPrevious(before)
    setScreen('saved')
  }

  async function signOut() {
    await api.logout().catch(() => {})
    setUser(null)
    setScreen('start')
  }

  const savedExercise = saved ? findExercise(saved.exercise) : undefined

  return (
    <div className="app">
      <header className="topbar">
        <button className="brand" onClick={() => setScreen('start')}>
          <Logo size={34} /> FormCheck
        </button>
        {screen === 'session' ? (
          <div className="topbar-right">
            <span className="muted">
              {exercise.name} · {modelInfo(modelId).name}
            </span>
            <button className="btn primary" onClick={finish}>
              Finish
            </button>
          </div>
        ) : (
          <div className="topbar-right">
            <button className={`btn ghost ${screen === 'research' ? 'active' : ''}`} onClick={() => setScreen('research')}>
              Research
            </button>
            {user ? (
              <>
                <button className="btn ghost" onClick={() => setScreen('history')}>
                  History
                </button>
                <span className="muted user-email">{user.email}</span>
                <button className="btn" onClick={signOut}>
                  Sign out
                </button>
              </>
            ) : (
              screen !== 'auth' && (
                <button className="btn" onClick={() => setScreen('auth')}>
                  Sign in
                </button>
              )
            )}
          </div>
        )}
      </header>

      {screen === 'session' && (
        <main className="session">
          <Camera file={file} exercise={exercise} onRep={addRep} modelId={modelId}>
            <div className="card">
              <span className="label">All reps</span>
              {reps.length === 0 ? (
                <p className="muted">Nothing yet.</p>
              ) : (
                <ol className="rep-list">
                  {[...reps].reverse().map((rep) => (
                    <li key={rep.n}>
                      <Plate label={rep.n} kind={kindOf(rep)} size={30} />
                      <span>{verdictOf(rep)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </Camera>
        </main>
      )}

      {screen === 'summary' && (
        <Summary
          exercise={exercise}
          clipName={clipName}
          reps={reps}
          onRestart={() => setScreen('start')}
          saveState={saveState}
          onSignIn={() => setScreen('auth')}
          previous={previous}
        />
      )}

      {screen === 'research' && <Research />}

      {screen === 'auth' && (
        <Auth
          onSignedIn={(u) => {
            setUser(u)
            setScreen('start')
          }}
          onCancel={() => setScreen('start')}
        />
      )}

      {screen === 'history' && user && (
        <History initialExercise={exerciseId} onOpen={openSaved} onStart={() => setScreen('start')} />
      )}

      {screen === 'saved' && saved && savedExercise && (
        <Summary
          exercise={savedExercise}
          clipName={saved.source}
          reps={saved.reps}
          savedAt={saved.createdAt}
          previous={previous}
          onRestart={() => {
            setExerciseId(savedExercise.id)
            setScreen('start')
          }}
          onBack={() => setScreen('history')}
          onDelete={async () => {
            if (!window.confirm('Delete this session from your history?')) return
            await api.deleteSession(saved.id)
            setScreen('history')
          }}
        />
      )}

      {screen === 'start' && (
        <main className="start">
          <section className="hero">
            <h1>Film your set. See what to fix on every rep.</h1>
            <p className="lead">
              FormCheck measures your joints through the camera, counts your reps and says out loud what to fix. The
              video is analysed on this device and never uploaded.
            </p>
            <Gauge />
            {!user && (
              <p className="hero-note muted">
                <button className="link" onClick={() => setScreen('auth')}>
                  Create a free account
                </button>{' '}
                to save your sessions and see your progress.
              </p>
            )}
          </section>

          <section className="card setup">
            <span className="label">1. Pick an exercise</span>
            <div className="exercise-grid">
              {EXERCISES.map((x) => (
                <button
                  key={x.id}
                  className={`exercise-option ${x.id === exerciseId ? 'selected' : ''}`}
                  onClick={() => setExerciseId(x.id)}
                >
                  {x.name}
                </button>
              ))}
            </div>

            <span className="label">2. Pose model</span>
            <div className="segmented model-picker">
              {(['movenet-thunder', 'mediapipe-full', 'yolo11n'] as const).map((id) => (
                <button key={id} className={id === modelId ? 'selected' : ''} onClick={() => pickModel(id)}>
                  {id === 'movenet-thunder' ? 'MoveNet (recommended)' : id === 'mediapipe-full' ? 'MediaPipe' : 'YOLO'}
                </button>
              ))}
            </div>
            <p className="muted small model-note">
              {modelInfo(modelId).name}: {modelInfo(modelId).note}.
              {modelInfo(modelId).family !== 'mediapipe' && ' The weight-on-toes check needs the feet, so it is off.'}
            </p>

            <span className="label">3. Start</span>
            <div className="actions">
              <button className="btn primary big" onClick={() => begin(null)}>
                Start camera
              </button>
              <label className="btn big">
                Upload a video
                <input
                  type="file"
                  accept="video/*"
                  hidden
                  onChange={(e) => {
                    begin(e.target.files?.[0] ?? null)
                    e.target.value = ''
                  }}
                />
              </label>
            </div>

            <div className="tips">
              <span className="label">Filming tips</span>
              <ul>
                <li>Phone side-on, at hip height, about 3 metres away</li>
                <li>Whole body in frame, feet included</li>
                <li>Hold still for a second before your first rep</li>
              </ul>
            </div>
          </section>
        </main>
      )}
    </div>
  )
}

export default App
