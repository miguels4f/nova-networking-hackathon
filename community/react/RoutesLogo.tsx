import logo from '../assets/routes.png'
import './routes-logo.css'

// Keep the original artwork intact. Frame the mark within the source's white margins.
export function RoutesLogo() {
  return <span className="routesLogo" aria-hidden="true"><img src={logo} alt="" /></span>
}
