import React from 'react';

export default class ErrorBoundary extends React.Component {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error('ShilpVani screen error:', error, info);
  }

  handleReset = () => {
    this.setState({ hasError: false });
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="app-error-state" role="alert">
        <h2>Something went wrong</h2>
        <p>Your saved catalogue is safe. Please try this screen again.</p>
        <button type="button" onClick={this.handleReset}>Try again</button>
      </div>
    );
  }
}
