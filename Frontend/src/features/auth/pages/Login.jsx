import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useAuth } from '../hooks/useAuth.js';
import AuthCard from '../components/AuthCard.jsx';

const Login = () => {
    const { loading, handleLogin } = useAuth();
    const navigate = useNavigate();

    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        try {
            const user = await handleLogin(email, password);
            navigate(user?.role === 'admin' ? '/admin/whatsapp-jobs' : '/dashboard');
        } catch (err) {
            setError(err.response?.data?.message || 'Unable to log in. Please try again.');
        }
    };

    return (
        <AuthCard
            title="Welcome back"
            subtitle="Log in to continue your job search."
            footer={<>Don&apos;t have an account? <Link to="/register">Sign up</Link></>}
        >
            <form onSubmit={handleSubmit} className="auth-form-body">
                {error && <div className="auth-error" role="alert">{error}</div>}

                <div className="form-field">
                    <label className="form-label" htmlFor="email">Email</label>
                    <input
                        id="email"
                        name="email"
                        type="email"
                        className="form-input"
                        placeholder="Enter email address"
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        disabled={loading}
                        required
                    />
                </div>

                <div className="form-field">
                    <label className="form-label" htmlFor="password">Password</label>
                    <input
                        id="password"
                        name="password"
                        type="password"
                        className="form-input"
                        placeholder="Enter password"
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        disabled={loading}
                        required
                    />
                </div>

                <button className="button primary-button auth-submit" type="submit" disabled={loading}>
                    {loading ? 'Logging in...' : 'Log in'}
                </button>
            </form>
        </AuthCard>
    );
};

export default Login;
