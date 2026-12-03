# Histórico de versões

## 1.7.0 — Login Simplificado, Atualizações Sem Flicker, Sorteio de 12 Temas (entre até 16) e Grade 3x4 Sem Scroll

- **Tela de Login Consertada e Simplificada**: Substituído o anel SVG externo por um cartão único centralizado (`simple-login-card`) com seletor de avatar circular em CSS puro (`72px`), campo de apelido preservado, botão amarelo `+ CRIAR SALA` e linha direta de código + `Prévia` + `Entrar`.
- **Fim da Sensação de Página Atualizando a Cada Ação**:
  - Removidas as animações keyframe de entrada (`room-enter`, `answer-appear`, `letter-pop`) que causavam piscadas de opacidade e deslocamento vertical ao atualizar o DOM.
  - Adicionada atualização in-place (`updateVotePillDomInPlace`) ao clicar nas pílulas de votação e ao ativar/desativar letras no lobby, além de preservação automática de `scrollTop` e foco.
- **Sorteio Automático de 12 Temas a partir de até 16 no Lobby**:
  - O anfitrião pode adicionar até **16 categorias** no lobby (`MAX_LOBBY_CATEGORIES = 16`).
  - Ao iniciar a partida (`startGame` ou `newGame`), caso existam mais de 12 categorias configuradas, o servidor sorteia aleatoriamente **12 categorias** (`drawMatchCategories`, `MAX_MATCH_CATEGORIES = 12`) para a partida.
- **12 Quadradinhos na Tela Sem Precisar Rolar para Baixo**:
  - A ficha de respostas (`stopots-play-grid`) agora utiliza uma grade compacta de **3 colunas × 4 linhas** (`repeat(3, minmax(0, 1fr))`) sem barra de rolagem interna (`overflow: visible`), permitindo visualizar e preencher os 12 temas de uma só vez.


## 1.6.0 — Lobby de Host/Convidado e Votação Anônima 100% Estilo StopotS

- **Lobby do Anfitrião (Host)**: Layout idêntico à referência visual do StopotS (sem campo de senha), permitindo selecionar a capacidade máxima de jogadores (`JOGADORES 1/10`), quantidade de rodadas (`RODADAS`), modo de STOP (`STOP`), tempo da rodada (`TEMPO`), gerenciar até 16 categorias (`CATEGORIAS`) e **ativar ou excluir individualmente qualquer letra de A a Z** (`LETRAS`).
- **Lobby dos Participantes (Convidados)**: Visualização sincronizada em tempo real de todas as configurações que o anfitrião realiza (rodadas, tempo, categorias e grade de letras A-Z), com rodapé animado `O DONO DA SALA ESTÁ CONFIGURANDO A PARTIDA :)`.
- **Chat Integrado na Área de Figurinhas**: Mantido na coluna direita com marca d'água `ENVIE FIGURINHAS`, barra de reações/figurinhas rápidas e chat em tempo real completo.
- **Votação Anônima por Clique (Verde / Cinza)**: Respostas da categoria exibidas de forma anônima em pílulas arredondadas; iniciam aprovadas em **verde (`VALIDADO!`)**, mudam para **cinza (`DENUNCIAR`)** com um clique para desaprovar, e voltam para **verde** ao clicar novamente, acompanhadas da barra de tempo listrada e do botão amarelo `AVALIAR`.
- **Áudio e Responsividade**: Efeitos sonoros leves via Web Audio API (com botão de mudo no topo) e adaptação responsiva para desktop, tablet e celular.


## 1.4.0 — conferência por categoria, STOP condicionado e interface simplificada

- A conferência agora exibe **todas as respostas dos outros jogadores de uma categoria por vez**, no mesmo painel, seguindo a dinâmica solicitada.
- Cada resposta possui controles individuais de **Válida** e **Inválida**; o jogador precisa votar em todas as respostas preenchidas da categoria antes de avançar.
- A navegação permite voltar para a categoria anterior e alterar votos antes de finalizar.
- O servidor valida a conclusão da conferência e não aceita `finishReview` enquanto existir resposta de outro jogador sem voto.
- O botão **STOP!** permanece bloqueado enquanto existir categoria sem resposta.
- O servidor também valida essa regra, impedindo que um cliente alterado encerre a rodada sem preencher todas as categorias.
- Mantida a sincronização em lote das respostas e a comunicação incremental durante a partida.
- Interface visual simplificada: menos gradientes, menos elementos decorativos, cartões mais planos, hierarquia mais clara e controles mais próximos de um jogo tradicional.
- Layout responsivo revisado para desktop, tablet e celular.
- Animações curtas e funcionais na troca de categoria, letra e estados dos campos; `prefers-reduced-motion` continua sendo respeitado.
- Cache-busting atualizado para a versão 1.4.0.
- Testes automatizados atualizados e todos os 14 testes passaram.

## 1.3.0 — digitação imediata, revisão individual e conexão mais leve

- Corrigido o desaparecimento/atraso de caracteres: o navegador mantém rascunhos locais e preserva espaços enquanto o jogador digita.
- Respostas sincronizadas em um único lote após 380 ms sem digitação; ao apertar STOP!, o lote pendente é enviado e confirmado antes de encerrar a rodada.
- Servidor deixou de transmitir o estado completo da sala a cada edição; envia apenas o contador de respostas preenchidas.
- Pequena tolerância no encerramento por tempo para receber a última sincronização pendente.
- Conferência redesenhada como fluxo sequencial: uma resposta por tela, voto válido/inválido com avanço automático, voltar e pular.
- Progresso de votos e conclusão de conferência são transmitidos por eventos pequenos, sem reenviar todas as respostas da sala.
- Chat atualizado por mensagem incremental em vez de reconstruir o lobby/jogo inteiro.
- Tempo de conferência ajustado conforme jogadores e categorias (60 segundos a 15 minutos).
- Identificador único por partida evita que rascunhos/votos da revanche sejam reaproveitados por engano.
- Ajustes de responsividade, campos maiores para digitação, animações curtas e suporte a `prefers-reduced-motion`.
- Reconexão mais rápida com atraso progressivo reduzido.
- Testes automatizados atualizados para digitação em lote e votação individual.

## 1.2.0 — correções do lobby e início da partida

- Corrigido o erro de renderização do lobby: o HTML retornado pela função agora é aplicado ao elemento principal da página.
- Painel de configuração do anfitrião movido para a área principal e destacado visualmente.
- Botão **COMEÇAR PARTIDA** explícito, com estado desabilitado até haver dois jogadores conectados.
- Controles para quantidade de rodadas, duração, letras K/W/Y, nomes compostos, repetição de palavras e categorias personalizadas.
- Configurações sincronizadas com os demais participantes e bloqueadas quando a partida começa.
- Proteção contra duplo início de partida e validação de anfitrião no servidor.
- Reserva de vaga e recuperação de sessão por até 45 segundos em desconexões/recarregamentos.
- Cache da interface desabilitado para facilitar a atualização após publicação de uma nova versão.
- Adicionados testes de renderização do lobby, configuração e transição para a rodada.
