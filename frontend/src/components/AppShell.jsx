import { Link, NavLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

// Header and page frame shared by every page a logged-in student sees.
export default function AppShell({ children }) {
  const { logout } = useAuth();
  return (
    <div className="dash">
      <header className="dash-top">
        <Link to="/dashboard" className="brand">Student Reviewer</Link>
        <nav className="topnav" aria-label="Main">
          <NavLink to="/dashboard">Home</NavLink>
          <NavLink to="/files">My files</NavLink>
        </nav>
        <button className="btn btn-quiet" onClick={logout}>Log out</button>
      </header>
      <main className="dash-main">{children}</main>
    </div>
  );
}
