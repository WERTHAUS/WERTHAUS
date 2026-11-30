# WERTHAUS - Gestão do portfólio

Aplicação estática para `https://werthaus.eng.br/gestao/`, integrada ao Supabase.

O código público contém somente a interface e a configuração pública do cliente. Os nomes dos clientes, fichas, comentários, histórico e lista de acesso ficam no banco privado e não devem ser incluídos neste repositório.

## Ativação

1. Aplicar `backend/schema.sql` no projeto Supabase escolhido.
2. Configurar a URL do site e o redirecionamento de autenticação para `https://werthaus.eng.br/gestao/`.
3. Inserir somente os e-mails autorizados na tabela privada `allowed_emails`. O primeiro login com e-mail verificado estabelece a associação por ID do usuário.
4. Carregar os dados iniciais diretamente no banco privado. A carga não faz parte do repositório público.
5. Preencher `config.js` com URL e chave pública/publishable. Nunca usar chave `service_role` no navegador.
6. Testar leitura sem autenticação, usuário autenticado sem autorização, edição com versão atual, conflito entre dispositivos, comentários e histórico antes de publicar.

## Revisões pelo ChatGPT

Com a conexão Supabase autorizada, consultar `public.wh_portfolio_snapshot()` e aplicar somente as alterações solicitadas usando as funções `wh_portfolio_update_project`, `wh_portfolio_add_comment` e `wh_portfolio_set_comment_state`. Ler a versão atual antes de editar. O acesso administrativo pelo SQL Editor/conector é permitido às contas administrativas do banco e registra a origem como administração do portfólio.

## Armazenamento e histórico

Fichas e comentários são gravados no servidor. Nenhuma alteração é confirmada na interface antes da resposta bem-sucedida do banco. A gravação da ficha e do evento de histórico ocorre na mesma transação. Conflitos de versão não sobrescrevem edições mais recentes.

O navegador conserva somente a sessão de autenticação. Ao sair, o conteúdo das fichas é removido da página. Exportações JSON são iniciadas pelo usuário e contêm dados privados.
