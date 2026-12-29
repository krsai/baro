import {useCallback, useLayoutEffect, useMemo} from 'react';

// Effects depend on the source identity. A manual retry still uses the latest
// translations. Keep separate slots so an old callback cannot load a new company.
export default function useSourceLoader(load, sourceDependencies) {
  const slot = useMemo(() => ({load}), sourceDependencies);
  useLayoutEffect(() => { slot.load = load; }, [slot, load]);
  return useCallback((...args) => slot.load(...args), [slot]);
}
