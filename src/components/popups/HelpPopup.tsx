import { PictureOutlined } from "@ant-design/icons";
import { open } from "@tauri-apps/plugin-shell";
import { Button, Image, Modal, theme } from "antd";
import classNames from "classnames";
import * as React from "react";
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { styled } from "styled-components";
import { getHelpDocument, getHelpHeadings, getHelpImageUrl, headingId } from "../../help/Help";
import { useTranslate } from "../../localization/Localization";
import type { CommonProps } from "../Types";

/**
 * The props for the {@link HelpPopup} component.
 */
type HelpPopupProps = {
    /** A value indicating whether this popup is visible. */
    visible: boolean;
    /** Occurs when the popup has been closed. */
    onClose: () => void;
} & CommonProps;

/**
 * Gets the plain text of rendered Markdown children, e.g. for a heading id.
 * @param node The React children.
 * @returns The text content.
 */
const textOf = (node: React.ReactNode): string => {
    if (typeof node === "string" || typeof node === "number") {
        return String(node);
    }
    if (Array.isArray(node)) {
        return node.map(textOf).join("");
    }
    if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
        return textOf(node.props.children);
    }
    return "";
};

/**
 * A popup showing the built-in help: the bundled Markdown document of the current language with its screenshots.
 */
const HelpPopup = ({
    className, //
    visible,
    onClose,
}: HelpPopupProps) => {
    const { translate, i18n } = useTranslate();
    const contentRef = React.useRef<HTMLDivElement>(null);
    const locale = i18n.language;

    const markdown = React.useMemo(() => getHelpDocument(locale), [locale]);
    const headings = React.useMemo(() => getHelpHeadings(markdown), [markdown]);
    const { token } = theme.useToken();
    const [activeId, setActiveId] = React.useState<string | undefined>(headings[0]?.id);

    // Start from the top whenever the help is opened or the language changes.
    React.useEffect(() => {
        if (visible) {
            contentRef.current?.scrollTo({ top: 0 });
            setActiveId(headings[0]?.id);
        }
    }, [visible, headings]);

    const components: Components = React.useMemo(
        () => ({
            h2: ({ children }) => <h2 id={headingId(textOf(children))}>{children}</h2>,
            // Open web links in the default browser instead of navigating the app window.
            a: ({ href, children }) => (
                <a
                    href={href}
                    onClick={e => {
                        e.preventDefault();
                        if (href) {
                            void open(href);
                        }
                    }}
                >
                    {children}
                </a>
            ),
            img: ({ src, alt }) => {
                const url = typeof src === "string" ? getHelpImageUrl(src, locale) : undefined;
                if (url === undefined) {
                    // The screenshot has not been added to src/help/img yet.
                    return (
                        <span className="Help-imagePlaceholder">
                            <PictureOutlined />
                            <span>{alt}</span>
                            <span className="Help-imagePlaceholderFile">{String(src ?? "")}</span>
                        </span>
                    );
                }
                return (
                    <span className="Help-image">
                        <Image src={url} alt={alt} />
                        {alt && <span className="Help-imageCaption">{alt}</span>}
                    </span>
                );
            },
        }),
        [locale]
    );

    // A heading clicked in the table of contents stays highlighted until its scroll ends,
    // even if the content cannot scroll it all the way to the top.
    const scrollingToHeading = React.useRef(false);

    // Highlight the last heading scrolled to the top of the content.
    const onContentScroll = React.useCallback(() => {
        const container = contentRef.current;
        if (container === null || scrollingToHeading.current) {
            return;
        }
        let current = headings[0]?.id;
        for (const heading of headings) {
            const element = document.getElementById(heading.id);
            if (element !== null && element.offsetTop <= container.scrollTop + 16) {
                current = heading.id;
            }
        }
        setActiveId(current);
    }, [headings]);

    // Scroll the heading to the top of the content. The content is the offset parent of the headings.
    const scrollToHeading = React.useCallback((id: string) => {
        const container = contentRef.current;
        const element = document.getElementById(id);
        if (container === null || element === null) {
            return;
        }
        setActiveId(id);
        const top = Math.min(element.offsetTop, container.scrollHeight - container.clientHeight);
        // No scroll event follows if the content is already there.
        scrollingToHeading.current = Math.abs(container.scrollTop - top) > 1;
        container.scrollTo({ top, behavior: "smooth" });
    }, []);

    const onContentScrollEnd = React.useCallback(() => {
        scrollingToHeading.current = false;
    }, []);

    return (
        <Modal //
            title={translate("helpTitle")}
            open={visible}
            width={960}
            footer={null}
            onCancel={onClose}
            centered
        >
            <div className={classNames(HelpPopup.name, className)}>
                <div className="Help-body">
                    <div className="Help-toc">
                        {headings.map(heading => (
                            <a
                                key={heading.id}
                                href={`#${heading.id}`}
                                className={classNames("Help-tocLink", {
                                    "Help-tocLink-active": heading.id === activeId,
                                })}
                                style={heading.id === activeId ? { color: token.colorPrimary } : undefined}
                                onClick={e => {
                                    e.preventDefault();
                                    scrollToHeading(heading.id);
                                }}
                            >
                                {heading.title}
                            </a>
                        ))}
                    </div>
                    <div
                        className="Help-content"
                        ref={contentRef}
                        onScroll={onContentScroll}
                        onScrollEnd={onContentScrollEnd}
                    >
                        <Markdown remarkPlugins={[remarkGfm]} components={components}>
                            {markdown}
                        </Markdown>
                    </div>
                </div>
                <div className="Popup-ButtonRow">
                    <Button onClick={onClose}>{translate("ok")}</Button>
                </div>
            </div>
        </Modal>
    );
};

const StyledHelpPopup = styled(HelpPopup)`
    display: flex;
    flex-direction: column;
    height: 70vh;
    .Help-body {
        display: flex;
        flex-direction: row;
        flex: 1;
        min-height: 0;
    }
    .Help-toc {
        display: flex;
        flex-direction: column;
        width: 200px;
        flex-shrink: 0;
        overflow: auto;
        margin-right: 16px;
        border-left: 2px solid rgba(128, 128, 128, 0.25);
    }
    .Help-tocLink {
        color: inherit;
        padding: 4px 0 4px 12px;
        margin-left: -2px;
        border-left: 2px solid transparent;
    }
    .Help-tocLink-active {
        border-left-color: currentColor;
    }
    .Help-content {
        /* Makes this the offset parent of the headings for scrolling to them. */
        position: relative;
        flex: 1;
        overflow: auto;
        padding-right: 8px;
        line-height: 1.6;
    }
    .Help-content h1 {
        margin-top: 0;
    }
    .Help-content table {
        border-collapse: collapse;
        width: 100%;
    }
    .Help-content th,
    .Help-content td {
        border: 1px solid rgba(128, 128, 128, 0.4);
        padding: 4px 8px;
        text-align: left;
    }
    .Help-content a {
        cursor: pointer;
    }
    .Help-image {
        display: flex;
        flex-direction: column;
        align-items: center;
        margin: 8px 0;
    }
    .Help-image .ant-image {
        max-width: 100%;
    }
    .Help-image img {
        max-width: 100%;
        border: 1px solid rgba(128, 128, 128, 0.4);
        border-radius: 4px;
    }
    .Help-imageCaption {
        font-size: 0.9em;
        opacity: 0.75;
        margin-top: 4px;
    }
    .Help-imagePlaceholder {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 4px;
        height: 160px;
        margin: 8px 0;
        border: 2px dashed rgba(128, 128, 128, 0.5);
        border-radius: 4px;
        opacity: 0.75;
    }
    .Help-imagePlaceholderFile {
        font-family: monospace;
        font-size: 0.85em;
    }
    .Popup-ButtonRow {
        display: flex;
        flex-direction: row;
        justify-content: flex-end;
        margin-top: 10px;
    }
    @media (max-width: 700px) {
        .Help-toc {
            display: none;
        }
    }
`;

export { StyledHelpPopup as HelpPopup };
