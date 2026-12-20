import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../features/auth/hooks/useAuth.js';
import { IconSpark } from './icons.jsx';

function AppHeader() {
    const { user, handleLogout } = useAuth();
    const location = useLocation();
    const navigate = useNavigate();

    const isAuthenticated = Boolean(user);
    const displayName = user?.name || user?.username || 'Account';

    const onLogout = async () => {
        await handleLogout();
        navigate('/');
    };

    const navItems = [
        { to: '/dashboard', label: 'Dashboard' },
        { to: '/jobs', label: 'Jobs' },
        { to: '/suggested-jobs', label: 'Suggested Jobs' },
        { to: '/apply/manual', label: 'Manual Apply' },
        { to: '/resumes', label: 'My Resumes' },
        { to: '/applications', label: 'Applied Jobs' },
        ...(user?.role === 'admin'
            ? [{ to: '/admin/whatsapp-jobs', label: 'Admin Jobs' }]
            : [])
    ];

    return (
        <header className="app-header">
            <div className="app-header__inner">
                <div className="app-header__left">
                    <Link className="app-header__brand" to={isAuthenticated ? '/dashboard' : '/'}>
                        <IconSpark size={18} /> ApplyMate <span>AI</span>
                    </Link>

                    {isAuthenticated && (
                        <nav className="app-header__nav" aria-label="Primary navigation">
                            {navItems.map((item) => {
                                const isActive = location.pathname === item.to;
                                return (
                                    <Link
                                        key={item.to}
                                        to={item.to}
                                        className={`app-header__link${isActive ? ' is-active' : ''}`}
                                    >
                                        {item.label}
                                    </Link>
                                );
                            })}
                        </nav>
                    )}
                </div>

                <div className="app-header__right">
                    {isAuthenticated ? (
                        <>
                            <span className="app-header__user">{displayName}</span>
                            <button
                                type="button"
                                className="button app-header__logout"
                                onClick={onLogout}
                            >
                                Logout
                            </button>
                        </>
                    ) : (
                        <>
                            <Link className="app-header__link" to="/login">Log In</Link>
                            <Link className="button primary-button app-header__cta" to="/signup">Sign Up</Link>
                        </>
                    )}
                </div>
            </div>
        </header>
    );
}

export default AppHeader;
