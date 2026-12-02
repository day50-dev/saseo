# Runs cells sent as JSON lines on stdin ({"code": ...}) in Main, like a notebook kernel; answers
# each with one JSON line: stdout, stderr, the last line's value, error. (No JSON package: the
# code string is read with Julia's own parser for string literals.)
function jstr(s::AbstractString)
    b = IOBuffer(); print(b, '"')
    for c in s
        c == '"' ? print(b, "\\\"") : c == '\\' ? print(b, "\\\\") : c == '\n' ? print(b, "\\n") :
        c == '\r' ? print(b, "\\r") : c == '\t' ? print(b, "\\t") : c < ' ' ? print(b, "\\u", string(UInt16(c), base=16, pad=4)) : print(b, c)
    end
    print(b, '"'); String(take!(b))
end
# {"code": "..."}: the value is a JSON string, which is (nearly) a Julia string literal once $ is escaped.
function code_of(line)
    m = match(r"\"code\"\s*:\s*(\"(?:[^\"\\]|\\.)*\")", line)
    m === nothing && return ""
    lit = replace(m.captures[1], r"\\u([0-9a-fA-F]{4})" => s"\\u{\1}", "\$" => "\\\$", r"\\/" => "/")
    Meta.parse(lit)
end
tail(s, n) = length(s) > n ? last(s, n) : s
for line in eachline(stdin)
    src = join(filter(l -> !startswith(lstrip(l), r"[%!;]"), split(code_of(line), '\n')), '\n')
    outf, errf = tempname(), tempname()
    result, failed = nothing, false
    open(outf, "w") do o
        open(errf, "w") do e
            redirect_stdout(o) do
                redirect_stderr(e) do
                    try
                        v = include_string(Main, src, "cell")
                        v === nothing || (result = sprint(show, MIME"text/plain"(), v; context=:limit => true))
                    catch err
                        failed = true
                        # The message, and where in the cell; Julia's own frames would bury it.
                        showerror(e, err isa LoadError ? err.error : err)
                        err isa LoadError && print(e, "\n(cell line ", err.line, ")")
                    end
                end
            end
        end
    end
    o, e = read(outf, String), read(errf, String)
    rm(outf); rm(errf)
    println("{\"stdout\":", jstr(tail(o, 20000)), ",\"stderr\":", jstr(tail(e, 8000)), ",\"result\":", result === nothing ? "null" : jstr(tail(result, 8000)), ",\"images\":[],\"error\":", failed, "}")
    flush(stdout)
end
