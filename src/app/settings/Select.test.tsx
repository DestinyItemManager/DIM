import { render, screen } from '@testing-library/react';
import { noop } from 'app/utils/functions';
import Select from './Select';

test('the setting label names the dropdown', () => {
  render(
    <Select
      label="Theme"
      name="theme"
      value="classic"
      options={[{ name: 'DIM Classic', value: 'classic' }]}
      onChange={noop}
    />,
  );

  expect(screen.getByRole('combobox', { name: 'Theme' })).toHaveProperty('value', 'classic');
});
