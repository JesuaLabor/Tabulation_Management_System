import React from 'react';
import { cx } from './Button';

export function PageHeader({ title, description, actions, children }) {
  return (
    <header className="ui-page-header">
      <div className="ui-page-header__text">
        <h1 className="ui-page-header__title">{title}</h1>
        {description && <p className="ui-page-header__description">{description}</p>}
      </div>
      {actions && <div className="ui-page-header__actions">{actions}</div>}
      {children}
    </header>
  );
}

export function Card({ as: Component = 'section', className, padded = true, children, ...rest }) {
  return (
    <Component className={cx('ui-card', padded && 'ui-card--padded', className)} {...rest}>
      {children}
    </Component>
  );
}

export function CardHeader({ title, description, actions, icon: Icon, as: Heading = 'h2', id }) {
  return (
    <div className="ui-card__header">
      <div className="ui-card__heading">
        {Icon && <Icon size={16} className="ui-card__icon" aria-hidden="true" />}
        <div>
          <Heading className="ui-card__title" id={id}>{title}</Heading>
          {description && <p className="ui-card__description">{description}</p>}
        </div>
      </div>
      {actions && <div className="ui-card__actions">{actions}</div>}
    </div>
  );
}

export function Toolbar({ children, className, label }) {
  return (
    <div className={cx('ui-toolbar', className)} role={label ? 'group' : undefined} aria-label={label}>
      {children}
    </div>
  );
}

export function ToolbarSpacer() {
  return <div className="ui-toolbar__spacer" />;
}

export function VisuallyHidden({ children, as: Component = 'span', ...rest }) {
  return <Component className="ui-sr-only" {...rest}>{children}</Component>;
}
