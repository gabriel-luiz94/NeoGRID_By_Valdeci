# NeoGrid — instruções do projeto

- Responder sempre em português.
- **Sempre que fizer qualquer alteração no código do NeoGrid, reinstalar automaticamente o aplicativo para o usuário ao final** (sem esperar pedido):
  1. rodar os testes (`npm run test:js`);
  2. gerar o build (`npm run app:build`);
  3. instalar silenciosamente o instalador mais recente (`NeoGrid_*_x64-setup.exe` mais novo em `rust\target\x86_64-pc-windows-gnu\release\bundle\nsis\`) com `/S` (ex.: `Start-Process -FilePath <setup> -ArgumentList '/S' -Wait`) e conferir se `%LOCALAPPDATA%\NeoGrid\neogrid-app.exe` foi atualizado;
  4. avisar o usuário que o app já foi reinstalado.
- Se o app estiver aberto e bloquear a instalação, avisar o usuário para fechar antes de continuar.
- Preservar alterações locais não commitadas do usuário; não revertê-las.
