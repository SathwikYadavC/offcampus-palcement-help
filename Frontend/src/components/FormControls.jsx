import React from 'react';

export function FormLabel({ htmlFor, children, className = '' }) {
    return (
        <label htmlFor={htmlFor} className={`form-label ${className}`.trim()}>
            {children}
        </label>
    );
}

export function FormError({ id, children }) {
    if (!children) return null;
    return (
        <p id={id} className="form-error error-text" role="alert">
            {children}
        </p>
    );
}

export function FormHelperText({ id, children }) {
    if (!children) return null;
    return (
        <p id={id} className="form-helper muted-text">
            {children}
        </p>
    );
}

export function FormInput({ className = '', error = false, ...props }) {
    return (
        <input
            className={`form-input${error ? ' is-invalid' : ''}${className ? ` ${className}` : ''}`}
            {...props}
        />
    );
}

export function FormTextarea({ className = '', error = false, rows = 4, ...props }) {
    return (
        <textarea
            rows={rows}
            className={`form-input form-textarea${error ? ' is-invalid' : ''}${className ? ` ${className}` : ''}`}
            {...props}
        />
    );
}

export function FormSelect({ className = '', error = false, children, ...props }) {
    return (
        <select
            className={`form-input form-select${error ? ' is-invalid' : ''}${className ? ` ${className}` : ''}`}
            {...props}
        >
            {children}
        </select>
    );
}

export function FormCheckbox({ label, className = '', ...props }) {
    return (
        <label className={`form-check ${className}`.trim()}>
            <input type="checkbox" className="form-checkbox" {...props} />
            <span>{label}</span>
        </label>
    );
}

export function FormRadio({ label, className = '', ...props }) {
    return (
        <label className={`form-check ${className}`.trim()}>
            <input type="radio" className="form-radio" {...props} />
            <span>{label}</span>
        </label>
    );
}

export function FormField({ id, label, error, helper, children }) {
    return (
        <div className="form-field">
            {label && <FormLabel htmlFor={id}>{label}</FormLabel>}
            {children}
            {helper && <FormHelperText>{helper}</FormHelperText>}
            {error && <FormError>{error}</FormError>}
        </div>
    );
}
