import { Component, type ErrorInfo } from 'react';
import { InvalidSchemaError } from './InvalidSchemaError';

interface InvalidSchemaBoundaryState {
  errorStack: string | null;
}

/**
 * Boundary for invalid schema errors.
 * Catches only `InvalidSchemaError` errors.
 *
 * @see https://reactjs.org/docs/error-boundaries.html
 */
export class InvalidSchemaBoundary extends Component<{ children: React.ReactNode }, InvalidSchemaBoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { errorStack: null };
  }

  componentDidCatch(error: Error, _errorInfo: ErrorInfo) {
    // Only catch in development
    // @todo Implement a better check
    const isDevEnvironment = window.location.hostname.includes('docker.so');

    if (error instanceof InvalidSchemaError && isDevEnvironment) {
      this.setState({ errorStack: error.message });
    } else {
      throw error;
    }
  }

  render() {
    const { errorStack } = this.state;
    const { children } = this.props;

    if (errorStack) {
      const [, errors] = errorStack.split('schema is invalid:');

      return (
        <div style={{ backgroundColor: 'salmon', padding: '28px' }}>
          <div>
            <h3>Invalid schema</h3>
            <ul>
              {errors.split(',').map((error: string, index: number) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: Fragments split from the error text can repeat, and the list is static.
                <li key={index}>{error}</li>
              ))}
            </ul>
          </div>
        </div>
      );
    }

    return children;
  }
}
