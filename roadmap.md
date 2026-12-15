- [x] Aprovar plano e preparar Lovable Cloud para persistir vistorias.
- [x] Construir os modos Campo, Escritório e Histórico & Relatórios com catálogo de Maputo.
- [x] Atualizar o indicador de economia para 20 minutos por vistoria.
- [x] Confirmar perfis personalizados, descontos percentuais e limites de stock por produto.
- [ ] Implementar login com perfis e restringir vistorias a utilizadores autenticados.
- [x] Permitir a criação segura do primeiro administrador no ecrã de acesso.
- [ ] Reforçar a validação exata de credenciais no servidor e testar diferenças de caracteres sem alterar palavras-passe.
- [ ] Implementar cadastro de empresas, prioridades opcionais e cópia no formato do ERP.
- [ ] Ligar o stock ao ERP (aguardando o nome do sistema e a disponibilidade de integração).
- [ ] Validar os fluxos, os avisos de segurança, os metadados e os testes; guardar as alterações.

## Design de referência NESPECTION
- [x] Tornar visíveis as ações de editar, eliminar e desativar produtos e o preço nos formulários; criação, edição, ativação e eliminação verificadas com produto temporário no computador e telemóvel.
- [x] Reproduzir o menu, cabeçalho, Dashboard, Catálogo, Marcas, Clientes, Rotas, detalhe do cliente e carrinho da imagem enviada, mantendo as funções existentes.
- [x] Verificar os ecrãs em computador e telemóvel, corrigir a compilação e executar os testes relacionados (47 passam). Dois testes anteriores da otimização de imagens continuam divergentes: esperam 800 px/85%, mas a configuração atual é 1600 px/95%; comportamento deixado intacto neste pedido visual.

## Otimização de fotografias
- [x] Criar fila persistente e operações administrativas reversíveis.
- [x] Implementar Canvas e painel com comparação e progresso.
- [x] Testar 10 produtos reais, retoma após recarregar, erros e restauração.
- [ ] Liberar catálogo completo após teste de 10 imagens bem-sucedido e aprovação: aguardando fotografias com fundo uniforme para 1909003 e 115669.

## Order workflow and zone coverage
- [x] Require company selection before adding products.
- [x] Focus order reports and recent orders on today, with date and status filters and completion action.
- [ ] Clarify and implement zone coverage (waiting for the location choice).
- [x] Verify order workflow in tests and the running app (6 tests pass; signed-in browser flow verified).
- [x] Fix the latest publishing build errors and verify the project builds again.
- [ ] Investigate and fix the newest preview/publishing syntax failure reported on December 15.
