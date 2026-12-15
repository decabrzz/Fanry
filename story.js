const bazaDeDatePovesti = [
    {
        id: "castelul-umbrelor",
        titlu: "Castelul Umbrelor",
        autor: "Ruxanda",
        descriere: "O invitație misterioasă te aduce la un bal unde fiecare alegere îți decide soarta.",
        emoji: "🏰",
        culoareCard: "linear-gradient(135deg, #3a1c71, #d76d77)",
        scenaStart: "s1",
        scene: {
            "s1": {
                vorbitor: "Narator",
                text: "Ploaia bătea încet în geamurile trăsurii când porțile masive ale castelului s-au deschis.",
                fundal: "linear-gradient(180deg, #0f2027, #203a43, #2c5364)",
                personaj: "",
                urmatoarea: "s2"
            },
            "s2": {
                vorbitor: "Dorian",
                text: "Ai ajuns, în sfârșit. Mulți s-au temut să vină în seara asta. Tu de ce ai acceptat?",
                fundal: "linear-gradient(180deg, #1a1a2e, #16213e)",
                personaj: "https://api.dicebear.com/9.x/adventurer/svg?seed=Dorian",
                alegeri: [
                    { text: "Nu mă tem de legende. (+1 Curaj)", urmatoarea: "s3_curaj", stat: "curaj" },
                    { text: "Am venit să aflu adevărul despre tine. (+1 Farmec)", urmatoarea: "s3_farmec", stat: "farmec" }
                ]
            },
            "s3_curaj": {
                vorbitor: "Dorian",
                text: "Curajul tău este admirabil... dar aici zidurile au ochi. Ai grijă în cine ai încredere.",
                fundal: "linear-gradient(180deg, #1a1a2e, #16213e)",
                personaj: "https://api.dicebear.com/9.x/adventurer/svg?seed=Dorian",
                urmatoarea: "final"
            },
            "s3_farmec": {
                vorbitor: "Dorian",
                text: "*Zâmbește ușor* Se pare că ești mult mai perspicace decât credeam. Vino, balul stă să înceapă.",
                fundal: "linear-gradient(180deg, #1a1a2e, #16213e)",
                personaj: "https://api.dicebear.com/9.x/adventurer/svg?seed=Dorian",
                urmatoarea: "final"
            },
            "final": {
                vorbitor: "Sistem",
                text: "Sfârșitul capitolului demo! Poți adăuga propriile replici din tab-ul 'Creează Poveste'.",
                fundal: "linear-gradient(180deg, #2b1055, #7597de)",
                personaj: "",
                urmatoarea: null
            }
        }
    }
];