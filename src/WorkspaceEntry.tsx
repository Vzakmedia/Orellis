import App from './App'
import { BackendProvider } from './lib/backend'

export default function WorkspaceEntry() {
  return <BackendProvider><App /></BackendProvider>
}
