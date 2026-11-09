import { createApp, type Component } from 'vue';

export function getDomByVueComponent(component: Component) {
  const div = document.createElement('div');
  const app = createApp(component);
  app.mount(div);
  return div;
}
