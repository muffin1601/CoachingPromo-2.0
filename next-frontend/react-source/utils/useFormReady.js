import { useEffect, useState } from "react";

// False until the page's scripts run. Before that the browser would submit a
// form itself, so keep its submit button disabled. Leave the fields of such a
// form uncontrolled (no `value`): React would overwrite what was typed early.
export default function useFormReady() {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return ready;
}
