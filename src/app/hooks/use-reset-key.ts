import { useState } from 'react'

// React resets the form after each action, which leaves the input of a controlled checkbox behind
// its state, so the next click would be lost. With this key, the box mounts again with each result (#186)
export const useResetKey = (state: object): number => {
  const [returnedState, setReturnedState] = useState(state)
  const [resetKey, setResetKey] = useState(0)
  if (state !== returnedState) {
    setReturnedState(state)
    setResetKey(resetKey + 1)
  }
  return resetKey
}
