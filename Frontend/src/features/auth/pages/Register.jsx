import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useAuth } from '../hooks/useAuth.js';
import AuthCard from '../components/AuthCard.jsx';

const Register = () => {
    const navigate = useNavigate();
    const [username, setUsername] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');

    const { loading, handleRegister } = useAuth();

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        try {
            await handleRegister(username, email, password);
            navigate('/');
        } catch (err) {
            setError(err.response?.data?.message || 'Unable to register. Please try again.');
        }
    };

    return (
        <AuthCard
            title="Create account"
            subtitle="Set up your profile and start matching in minutes."
            footer={<>Already have an account? <Link to="/login">Log in</Link></>}
        >
            <form onSubmit={handleSubmit} className="auth-form-body">
                {error && <div className="auth-error" role="alert">{error}</div>}

                <div className="form-field">
                    <label className="form-label" htmlFor="username">Username</label>
                    <input
                        id="username"
                        name="username"
                        type="text"
                        className="form-input"
                        placeholder="Enter username"
                        autoComplete="username"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        disabled={loading}
                        required
                    />
                </div>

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
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        disabled={loading}
                        required
                    />
                </div>

                <button className="button primary-button auth-submit" type="submit" disabled={loading}>
                    {loading ? 'Creating account...' : 'Register'}
                </button>
            </form>
        </AuthCard>
    );
};

export default Register;
