## 2.0.1 — Polimento final de interface e correções da v2.0

- **Rolagem na tela de resultados:** corrigido o corte vertical das categorias expandidas em `.stopots-result-list` (`flex: 0 0 auto` em `.result-player` e rolagem interna livre em desktop e mobile) com preservação da posição de scroll.
- **Roleta de sorteio sem spoiler:** a letra sorteada e os detalhes do modo Sobrecarga agora permanecem ocultos sob o marcador `?` enquanto a roda gira, revelando-se somente no instante exato em que a roleta para (`2,32s`), com fundo desfocado e respeito a `prefers-reduced-motion`.
- **Barras de rolagem Sunset Game:** substituídas as scrollbars padrão do navegador em todo o site por barras personalizadas sem setas nativas, com trilho escuro e cursor amarelo/laranja (incluindo fallback dedicado para Firefox).
- **Tela de votação centralizada:** cabeçalho, cartões de resposta e botão `AVANÇAR` agora ficam centralizados para facilitar a leitura; removido o risco atravessado que recaía sobre o texto de motivo de invalidação automática.
- **Documentação:** `README.md` reescrito para lançamento final no GitHub.

## 2.0.0 — Reformulação visual Sunset Game 2.0, Modo Sobrecarga e polimento geral

### Novo Modo de Jogo — Sobrecarga (Overdrive)
- Adicionado seletor de modo de jogo no lobby (**Clássico** ou **Sobrecarga**), controlado e validado integralmente no servidor (`lib/overdrive.js`).
- **Categoria Dourada (2x):** cada rodada destaca uma categoria ativa valendo o dobro de pontos (`20` pts única / `10` pts repetida).
- **Mutadores de Rodada:** sorteados sem repetição imediata — *Palavra Longa* (7+ letras = +3 pts), *Curto e Grosso* (máx. 6 letras), *Letra Banida* (letra secundária proibida) e *Tudo ou Nada* (-3 pts por erro ou em branco, piso 0).
- **Pânico Pós-STOP (10s):** ao completar tudo e apertar STOP no modo Sobrecarga, os demais jogadores ganham até 10 segundos finais para salvar respostas; quem acionou o STOP ganha bônus de **+5 pts (STOP Perfeito)** se todas as suas respostas forem aprovadas.

### Design e Experiência
- Reformulação visual completa preservando a paleta **Sunset Game** (`#181124`, `#2b204e`, `#ffd000`, `#ff6b35`, `#fff8e8`) sem glow/neon, com estética de mesa arcade tátil e bordas nítidas.
- Tela inicial reorganizada em dois blocos (vitrine de avatar com seletor rápido de todos os 9 personagens + entrada rápida e radar de salas públicas exibindo modo e avatar do anfitrião).
- Barra superior compacta, eliminação de espaços mortos no lobby e na partida, cabeçalho do chat redesenhado sem espremer o subtítulo e lista de jogadores limpa.
- Reorganização completa de `public/style.css` removendo camadas conflitantes herdadas, preservando chat em 3 faixas, alinhamento ao topo no desktop, acessibilidade (`--chat-font-size`, `prefers-reduced-motion`) e responsividade mobile/paisagem.

### Novas Funcionalidades de Jogabilidade
- **Retornar ao Lobby (`returnToLobby`):** ao fim da partida, o anfitrião pode voltar ao lobby mantendo os participantes para reconfigurar a sala sem recriá-la.
- **Pacotes prontos de categorias no Lobby:** presets de 1 clique (*Clássico*, *Diversão*, *Cultura Pop* e *Tech & Games*).
- **Validação visual ao vivo nos campos:** aviso discreto por categoria durante a digitação (letra inicial, palavra composta bloqueada, repetição ou regra do Mutador) sem travar a digitação nem alterar espaços.
- **Fluxo turbo de teclado:** `Enter` salta para a próxima categoria vazia; `Ctrl + Enter` dispara `STOP!` quando tudo estiver preenchido.
- **Progresso ao vivo dos rivais:** barra e contador `X/12` atualizados em tempo real nos cartões de jogadores via `playerProgress`.
- **Prêmios de fim de partida (Awards):** *Dedo Mais Rápido*, *Mente Única*, *Rodada Explosiva* e *Mestre da Sobrecarga*.
- **Áudio procedural via Web Audio API:** efeitos sintetizados para início de rodada, últimos 5 segundos, Pânico Pós-STOP, STOP, votação e pódio.

### Correções de Bugs da 1.7.1
- Corrigido o truncamento de nomes de avatares no servidor (`cleanText(payload.avatar, 32)` em vez de `8`), garantindo que todos os 9 avatares PNG selecionados sejam respeitados.
- Corrigida a sobrescrita de votos manuais quando um lote tardio de `syncAnswers` chegava na janela de graça de 1,5 s da conferência.
- Corrigido o avanço coletivo da conferência ao desconectar ou sair um jogador pendente (`tryAdvanceSharedReviewWhenReady`).
- Removido o broadcast duplicado em `advanceReview` quando todos os participantes ficam prontos.
- Completada a migração de identidade na reconexão (`migratePlayerIdentity`) para atualizar também `stoppedBy`, `panicTriggeredBy`, `lastRound.results`, `matchStats` e `matchAwards`.
- Garantida a remoção do socket de salas anteriores ao criar ou entrar em outra sala sem sair previamente.
- Corrigida a remoção do aviso `.chat-empty-state` e poda de nós antigos ao receber mensagens em tempo real via `newChatMessage`.
- Limpeza completa de timers e overlays ao clicar em `SAIR`.
- Uniformização do indicador de status de conexão na tela inicial e envio proativo de rascunhos ao zerar o relógio da rodada.

## 1.7.0 — Acessibilidade do chat e experiência mobile

- Adicionados controles para diminuir, restaurar e aumentar a fonte do chat (12, 14, 16 e 18 px).
- A preferência de tamanho da fonte fica salva localmente no navegador e é mantida ao atualizar ou trocar de fase.
- Aumentado o tamanho padrão das mensagens do chat para facilitar a leitura.
- Criado um layout dedicado para celulares: tabuleiro em uma coluna, partida em primeiro plano e lista de jogadores horizontal.
- Aumentadas as áreas de toque dos campos, botões, envio de mensagens e figurinhas.
- Adaptados painel de votação, configurações, tutorial e barra de ações para telas estreitas.
- Incluído ajuste específico para celulares em orientação horizontal e respeito à área segura do dispositivo.

## 1.6.0 — Roleta sincronizada, chat redesenhado e tutorial integrado

- A roleta usa as letras habilitadas e calcula a rotação para a letra escolhida pelo servidor parar sob o ponteiro; a letra sorteada aparece em destaque após o giro.
- A letra sorteada também é incluída na roleta caso a lista local esteja momentaneamente desatualizada.
- Reformulado o chat com layout em três faixas: cabeçalho, área de mensagens rolável e rodapé fixo.
- Mensagens de jogadores agora têm avatar, nome, horário e balão; avisos do sistema ficam centralizados e textos longos quebram sem estourar a coluna.
- Removida a marca d’água “ENVIE FIGURINHAS” do fundo da conversa.
- A barra de figurinhas e o campo de mensagem ficam fixos no rodapé, sem empurrar ou comprimir a lista.
- Adicionado o botão visível **COMO JOGAR**, com tutorial, pontuação, temas e valores das configurações atuais.
- O guia inclui uma orientação específica para o anfitrião preparar a sala antes de iniciar a partida.

## 1.5.1 — Correção definitiva do dimensionamento do chat

- Limitada a altura da área de mensagens para que o conteúdo não aumente a altura intrínseca da coluna nem do tabuleiro.
- A lista agora usa rolagem interna com flex-basis zero, enquanto o rodapé de figurinhas e envio permanece fixo.
- Adicionados limites específicos para tablet e celular e contenção de mensagens muito longas.

## 1.5.0 — Avanço por prontidão, roleta de letras e ajustes de ritmo

- Adicionado botão AVANÇAR na conferência: cada jogador marca quando terminou de votar e a categoria muda para todos assim que todos os jogadores conectados estiverem prontos.
- O cronômetro da categoria continua como limite máximo e fallback.
- Adicionada animação de roleta para revelar a letra no início de cada rodada.
- Corrigido o crescimento do painel de chat ao receber novas mensagens.
- Rebalanceado o tempo de votação por tema para 10–30 segundos, proporcional ao número de participantes, reduzindo esperas excessivas em partidas longas.

# Changelog

## 1.4.1 — Votação sincronizada por tema para toda a sala
- Corrigido o funcionamento do temporizador da conferência: cada categoria agora tem um único prazo compartilhado por todos os participantes.
- Todos os jogadores permanecem na mesma categoria durante o intervalo; quem termina seus votos antes aguarda o restante do tempo.
- Ao fim do prazo, o servidor avança a categoria para todos simultaneamente e inicia um novo prazo compartilhado.
- Removida a navegação manual entre temas e a conclusão individual da conferência.
- O servidor rejeita votos enviados para categorias fora da etapa global ativa e votos recebidos depois do prazo.
- A rodada termina automaticamente quando o tempo do último tema acaba.
- Atualizados os identificadores de versão e cache-busting para `1.4.1`.

## 1.4.0 — Temporizador individual por tema na conferência
- Substituído o cronômetro único da fase de votação por temporizadores independentes para cada categoria e cada jogador.
- O prazo de um tema começa quando o jogador o abre pela primeira vez; revisitar o tema não reinicia sua contagem.
- O servidor controla os prazos, bloqueia votos após o vencimento e avança automaticamente para o próximo tema quando o tema atual acaba.
- Temas expirados podem ser consultados, mas não recebem votos tardios; eles são ignorados ao avançar e ao concluir a avaliação, evitando travamentos quando o prazo termina.
- Cada jogador pode avançar em seu próprio ritmo; a conclusão individual continua sincronizada com os demais participantes.
- O tempo por tema é calculado conforme a quantidade de jogadores (mínimo de 12 segundos, máximo de 45 segundos).
- Atualizados os identificadores de versão e cache-busting para `1.4.0`.

## 1.2.0 — Avatares ilustrados, ícones e animações
- Substituídos os avatares emoji por nove personagens PNG enviados pelo usuário, compartilhados entre seleção, jogadores, chat e resultados.
- Substituídos ícones decorativos da interface por SVGs cartoonescos próprios, mantendo os emojis apenas nas figurinhas e mensagens do chat.
- Corrigido o dimensionamento do painel de chat, limitando lista, figurinhas e formulário à largura disponível, inclusive em telas menores.
- Adicionada animação de STOP com placa ilustrada e nome do jogador logo abaixo, exibida ao entrar na fase de conferência quando alguém encerra a rodada.
- Adicionadas transições suaves entre fases e interações com respeito à preferência de movimento reduzido do sistema.
- Nenhuma regra de partida, validação, votação, pontuação ou sincronização foi alterada.
- Atualizados os identificadores de versão e cache-busting para `1.2.0`.


## 1.1.1 — Correções de interface
- Corrigido o desenho e removida a rotação da engrenagem no cabeçalho das configurações.
- A lista de jogadores agora ocupa apenas a altura necessária, sem um bloco vazio excessivo abaixo dos participantes.
- O detalhamento dos pontos ganhou rolagem interna e altura limitada para não esticar todo o tabuleiro ao expandir os resultados.
- A votação voltou a posicionar as respostas logo abaixo do título e restaurou o cartão lilás para respostas marcadas como inválidas.
- Removida a legenda “DENUNCIAR”; o indicador “VALIDADO!” continua aparecendo quando uma resposta é aprovada.
- Nenhuma regra de jogo, voto, cálculo de pontos ou sincronização foi alterada.
- Atualizados os identificadores de versão e cache-busting para `1.1.1`.

## 1.1.0 — StoopON! / Sunset Game
- Renomeada a identidade visível do jogo para **StoopON!** (marca, título e metadados da página).
- Aplicada a paleta Sunset Game: roxo noite `#181124`, painel `#2b204e`, amarelo `#ffd000`, laranja `#ff6b35` e texto marfim `#fff8e8`.
- Mantida a estrutura visual arcade, com molduras, cartões, hexágono de letra e botões arredondados.
- Removidos efeitos de brilho difuso; as sombras restantes são curtas e escuras.
- Nenhuma regra de partida, votação, pontuação ou sincronização foi alterada.
- Atualizados os identificadores de versão e o cache-busting para `1.1.0`.
- Testes automatizados: 14/14 aprovados.

## 1.0.0 — Versão-base
- Jogo de Stop/Adedonha multiplayer com criação e entrada em salas.
- Lobby e configuração de partidas, rodadas com letra sorteada, preenchimento de categorias e encerramento por STOP.
- Conferência das respostas, votação, cálculo de pontuação, resultados e ranking.
- Chat em tempo real e suporte à reconexão de jogadores.


### Atualização 1.3.0

- Substitui entrada por código e prévia por salas públicas no servidor LAN atual.
- Adiciona listagem/atualização das salas disponíveis e entrada direta por identificador de convite.
- Gera links de convite com IP local, porta do anfitrião e destino da sala.
- Adiciona endpoint de informações LAN e rota de listagem das salas públicas.
- Mantém identificador de sala e token de sessão para recuperação/reconexão sem exigir código do jogador.
- Atualiza a documentação para operação em rede local, sem servidor central na internet.


### Atualização 1.3.1

- Ajustada a inicialização HTTP para usar o endereço não especificado do sistema, com suporte dual-stack quando disponível, atendendo localhost por IPv4/IPv6 e mantendo o acesso LAN IPv4.
- Adicionadas mensagens claras para porta ocupada ou permissão de bind negada.
- Criado inicializador Windows que verifica Node.js, instala dependências quando necessário, aguarda o health-check e abre o jogo automaticamente em `127.0.0.1`.
- Documentado que o acesso local não requer regra de firewall, enquanto conexões recebidas pela LAN continuam sujeitas às permissões do sistema e da rede.


### Atualização 1.3.2

- Restaurado o bind explícito em `0.0.0.0`, garantindo que o servidor escute em todas as interfaces IPv4, incluindo loopback e a interface LAN.
- Mantida a exibição dos endereços IPv4 locais para que outros dispositivos usem o IP do anfitrião na mesma porta.
- O endpoint `/health` informa a versão ativa e o inicializador identifica instâncias antigas para evitar reutilizá-las por engano.
- Atualizados os identificadores de versão e cache-busting para `1.3.2`.

## 1.7.1 — Correção de rolagem vertical da tela
- Remove o alinhamento vertical centralizado quando o tabuleiro está aberto, evitando que a parte superior da partida seja cortada quando o conteúdo ultrapassa a altura da janela.
- Em telas desktop, limita o tabuleiro à altura disponível e mantém o painel central rolável quando necessário.
- Mantém o chat em uma faixa de altura controlada, com rolagem exclusiva na lista de mensagens e rodapé fixo.
