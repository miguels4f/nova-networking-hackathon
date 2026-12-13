import logo from '../assets/routes.png'
import logoGreen from '../assets/routes-green.png'
import './routes-logo.css'

// Keep the original artwork intact. Frame the mark within the source's white margins.
// The green copy (same artwork, blues recoloured) shows in the green themes (.career, .founders).
export function RoutesLogo() {
  return <span className="routesLogo" aria-hidden="true"><img className="blue" src={logo} alt="" /><img className="green" src={logoGreen} alt="" /></span>
}
